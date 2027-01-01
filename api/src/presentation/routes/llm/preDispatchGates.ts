/**
 * The ONE pre-dispatch gate sequence every completion surface runs before it dispatches
 * (`/v1/chat/completions`, `/v1/messages`): the Idempotency-Key grammar, then strict-pin
 * entitlement, premium selection, the credit gate (`creditGate`), the daily token burst
 * guard, the Idempotency-Key replay / no-op guard, the plan's `max_tokens` ceiling and,
 * last, the AI-credit hold for a paid call. Each refusal is the
 * `Response` to send. A surface that skips one is a bypass (`/v1/messages` skipped six);
 * a surface that needs another error shape maps the refusal afterwards
 * (`anthropicErrors`), it does not re-run the checks.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { resolveTenantLimits } from '../../../domain/tenant/tenantLimits';
import { isUnmeteredAccess } from '../../../domain/tenant/limitResolver';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import type { CreditPolicy } from '../../../application/credits/creditPolicy';
import {
  createCacheIdempotencyStore,
  IDEMPOTENCY_KEY_HEADER,
  isStorableStatus,
  parseIdempotencyKey,
  requestFingerprint,
  type IdempotencyStore,
} from '../../../application/shared/idempotentReplay';
import { enforceTokenCaps, type TokenCapUsage } from './gatewayGuards';
import { gatePremiumSelection, gateStrictPin, replayIdempotentRequest } from './chatCompletionGates';
import { creditGateDeps, gateCredits, holdCreditsForCall, releaseHoldInBackground } from './creditGate';
import { completionPoolAccess, poolProduct } from './completionPoolAccess';
import type { ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';
import { apiGateDeps, gateApiWallet, isApiBilled, releaseApiHoldInBackground } from './apiWalletGate';
import type { TenantAccess } from './access';

/** The request's Idempotency-Key — null when absent — or the 400 for a malformed one. */
export function readIdempotencyKey(c: Context<HonoEnv>): { blocked: Response } | { idempotencyKey: string | null } {
  const parsed = parseIdempotencyKey(c.req.header(IDEMPOTENCY_KEY_HEADER));
  if (parsed === 'invalid') {
    return { blocked: c.json({ error: `${IDEMPOTENCY_KEY_HEADER} must be 1-128 visible ASCII characters`, code: 'idempotency_key_invalid' }, 400) };
  }
  return { idempotencyKey: parsed };
}

/** Clamp `max_tokens` down to the plan ceiling (never reject). Usage-limits-exempt callers and unlimited daily-limit overrides bypass. */
export function clampMaxTokens(access: TenantAccess, body: { max_tokens?: unknown }): void {
  const ceiling = resolveTenantLimits(access).maxTokensPerRequest;
  const exempt = isUnmeteredAccess(access);
  if (!exempt && ceiling > 0 && typeof body.max_tokens === 'number' && body.max_tokens > ceiling) body.max_tokens = ceiling;
}

/**
 * Cache a successful NON-streaming body so a retry with the same Idempotency-Key REPLAYS
 * it (200) rather than meeting the 409 guard — transparent cron retries. A streamed
 * answer is not storable. Fire-and-forget: never delays the response; a failed write
 * falls back to the 409 guard.
 */
export function storeIdempotentResponse(
  c: Context<HonoEnv>,
  access: TenantAccess,
  gates: PreDispatchPassed,
  idempotencyKey: string | null,
  status: number,
  body: string,
): void {
  if (!idempotencyKey || !isStorableStatus(status)) return;
  c.executionCtx.waitUntil(
    gates.idempotencyStore.put(access.tenantId, idempotencyKey, {
      fingerprint: gates.idempotencyFingerprint, status, body, contentType: 'application/json',
    }).catch((error) => { /* cache write is best-effort */
      reportCaughtError(error, { source: 'presentation/routes/llm/preDispatchGates.ts', operation: 'idempotencyStorePut' });
    }),
  );
}

export interface PreDispatchPassed {
  premiumSelected: boolean;
  pinnedModel: string;
  caps: TokenCapUsage;
  idempotencyStore: IdempotencyStore;
  idempotencyFingerprint: string;
  /** What the tenant's credit balance lets this call do (route, holds, refusals). */
  creditPolicy: CreditPolicy;
  /** The hold placed for this paid call, settled by the usage-row debit; null when none. */
  creditHoldId: string | null;
  /** Set on a call funded by the `api_usd` wallet (a hand-made `bfk_*` key): its hold, volume tier
   *  and router baseline, carried to the usage row. Null for every in-app call. */
  apiCall: ApiCallRecord | null;
}

/** What the gates decided about who funds this call, as both completion routes carry it on. */
export function callFunding(c: Context<HonoEnv>, access: TenantAccess, { creditPolicy, creditHoldId, apiCall }: PreDispatchPassed) {
  // An API-wallet call or an unmetered caller is served from the funded pool whatever the
  // account's plan; product, isPro and the pool all read this ONE access (`completionPoolAccess`).
  const poolAccess = completionPoolAccess(access, { apiBilled: apiCall != null, unmetered: creditPolicy.unmetered });
  return {
    poolAccess,
    isPro: poolProduct(poolAccess).isPro,
    // How the gateway routed + metered this call — what the usage row alone cannot say.
    creditRoute: { freeRoute: creditPolicy.autoOnly, unmetered: creditPolicy.unmetered },
    // A hold the call placed is given back whenever no usage row will settle it.
    releaseHold: (): void => {
      releaseHoldInBackground(c, access.tenantId, creditHoldId);
      releaseApiHoldInBackground(c, access.tenantId, apiCall?.holdId);
    },
  };
}

/**
 * The answer an Idempotency-Key already has, or the store and fingerprint this call's answer is kept with.
 * A streamed answer is not storable, and an un-replayable retry must still meet the
 * usage-log 409 guard, so this uses the middleware's store PORT and policy directly.
 */
async function replayGate(
  c: Context<HonoEnv>, access: TenantAccess, idempotencyKey: string | null,
): Promise<{ blocked: Response } | Pick<PreDispatchPassed, 'idempotencyStore' | 'idempotencyFingerprint'>> {
  const idempotencyStore = createCacheIdempotencyStore(c.env);
  const idempotencyFingerprint = requestFingerprint(c.req.method, c.req.path);
  const replayed = idempotencyKey
    ? await replayIdempotentRequest(c, access.tenantId, idempotencyKey, idempotencyStore, idempotencyFingerprint)
    : null;
  return replayed ? { blocked: replayed } : { idempotencyStore, idempotencyFingerprint };
}

/**
 * The gate sequence of an API-key call (the `api_usd` wallet funds it): the wallet gate replaces
 * strict-pin entitlement, premium selection and the credit gate; the per-request idempotency
 * guard still runs. No plan token cap applies — the prepaid balance is the bound.
 */
async function runApiPreDispatchGates(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: ChatCompletionRequest,
  opts: { byoVendors: ReadonlySet<string>; idempotencyKey: string | null },
): Promise<{ blocked: Response } | PreDispatchPassed> {
  // Replay BEFORE the hold: a replayed answer must not set aside the wallet for a call it never makes.
  const replay = await replayGate(c, access, opts.idempotencyKey);
  if ('blocked' in replay) return replay;
  const deps = apiGateDeps(c);
  const api = await gateApiWallet(c, access, body, { byoVendors: opts.byoVendors }, deps);
  if ('blocked' in api) return api;
  return {
    premiumSelected: false,
    pinnedModel: api.pinnedModel,
    caps: { usageToday: 0, planDailyLimit: 0 },
    ...replay,
    creditPolicy: api.policy,
    creditHoldId: null,
    apiCall: api.apiCall,
  };
}

/**
 * Run the gates in order against `body`, which they may normalize in place
 * (`modelStrict`, a clamped `max_tokens`). Returns the refusal, or what the handler
 * carries on with.
 */
export async function runPreDispatchGates(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: ChatCompletionRequest,
  opts: { freeOnly?: boolean; byoVendors: ReadonlySet<string>; idempotencyKey: string | null },
): Promise<{ blocked: Response } | PreDispatchPassed> {
  // An API key is a different wallet with a different price card: one door, two ledgers.
  if (opts.freeOnly && isApiBilled(access)) {
    return { blocked: c.json({ error: 'A Web session is required', code: 'free_route_session_required', terminal: true }, 403) };
  }
  if (isApiBilled(access)) return runApiPreDispatchGates(c, access, body, opts);

  const strictRefusal = gateStrictPin(c, access, body, opts.byoVendors);
  if (strictRefusal) return { blocked: strictRefusal };
  const premiumGate = await gatePremiumSelection(c, access, body, opts.byoVendors);
  if ('blocked' in premiumGate) return premiumGate;

  // What the credit balance allows: a pinned paid model at zero credits (or a Free BYO call
  // with no credit for its fee, or Auto's window used up) is a 402; otherwise the policy
  // decides the route. The hold itself is placed LAST, once nothing can refuse the call.
  const deps = creditGateDeps(c);
  // An idempotent retry of an already served free request must not spend quota twice.
  const earlyReplay = opts.freeOnly && opts.idempotencyKey ? await replayGate(c, access, opts.idempotencyKey) : null;
  if (earlyReplay && 'blocked' in earlyReplay) return earlyReplay;

  const credit = await gateCredits(access, {
    ...(opts.freeOnly ? { freeOnly: true } : {}),
    pinnedModel: premiumGate.pinnedModel, premiumSelected: premiumGate.premiumSelected, byoVendors: opts.byoVendors,
  }, deps);
  if ('blocked' in credit) return credit;

  // Shared cache-discounted gate (per tenant). Returns the 402 to send, or the usage
  // numbers the response headers report.
  const caps = await enforceTokenCaps(c, access);
  if ('blocked' in caps) return caps;

  const replay = earlyReplay ?? await replayGate(c, access, opts.idempotencyKey);
  if ('blocked' in replay) return replay;

  clampMaxTokens(access, body);
  const hold = await holdCreditsForCall(access, body, { ...credit, pinnedModel: premiumGate.pinnedModel }, deps);
  if ('blocked' in hold) return hold;
  return { ...premiumGate, caps, ...replay, creditPolicy: credit.policy, creditHoldId: hold.creditHoldId, apiCall: null };
}
