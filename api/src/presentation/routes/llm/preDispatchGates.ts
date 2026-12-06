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
import { getLimits } from '../../../domain/tenant/PlanLimits';
import { hasUnlimitedUsageOverride } from '../../../domain/tenant/limitResolver';
import { parsePlan } from '../../../domain/tenant/effectivePlan';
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
import { creditGateDeps, gateCredits, holdCreditsForCall } from './creditGate';
import type { TenantAccess } from './access';

/** The request's Idempotency-Key — null when absent — or the 400 for a malformed one. */
export function readIdempotencyKey(c: Context<HonoEnv>): { blocked: Response } | { idempotencyKey: string | null } {
  const parsed = parseIdempotencyKey(c.req.header(IDEMPOTENCY_KEY_HEADER));
  if (parsed === 'invalid') {
    return { blocked: c.json({ error: `${IDEMPOTENCY_KEY_HEADER} must be 1-128 visible ASCII characters`, code: 'idempotency_key_invalid' }, 400) };
  }
  return { idempotencyKey: parsed };
}

/** Clamp `max_tokens` down to the plan ceiling (never reject). Superadmins and unlimited daily-limit overrides bypass. */
export function clampMaxTokens(access: TenantAccess, body: { max_tokens?: unknown }): void {
  const ceiling = getLimits(parsePlan(access.effectivePlan)).maxTokensPerRequest;
  const exempt = access.isSuperadmin || hasUnlimitedUsageOverride(access);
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
  opts: { byoVendors: ReadonlySet<string>; idempotencyKey: string | null },
): Promise<{ blocked: Response } | PreDispatchPassed> {
  const strictRefusal = gateStrictPin(c, access, body, opts.byoVendors);
  if (strictRefusal) return { blocked: strictRefusal };
  const premiumGate = await gatePremiumSelection(c, access, body, opts.byoVendors);
  if ('blocked' in premiumGate) return premiumGate;

  // What the credit balance allows: a pinned paid model at zero credits (or a Free BYO call
  // with no credit for its fee, or Auto's window used up) is a 402; otherwise the policy
  // decides the route. The hold itself is placed LAST, once nothing can refuse the call.
  const deps = creditGateDeps(c);
  const credit = await gateCredits(access, {
    pinnedModel: premiumGate.pinnedModel, premiumSelected: premiumGate.premiumSelected, byoVendors: opts.byoVendors,
  }, deps);
  if ('blocked' in credit) return credit;

  // Shared cache-discounted gate (per tenant). Returns the 402 to send, or the usage
  // numbers the response headers report.
  const caps = await enforceTokenCaps(c, access);
  if ('blocked' in caps) return caps;

  // A streamed answer is not storable, and an un-replayable retry must still meet the
  // usage-log 409 guard, so this uses the middleware's store PORT and policy directly.
  const idempotencyStore = createCacheIdempotencyStore(c.env);
  const idempotencyFingerprint = requestFingerprint(c.req.method, c.req.path);
  if (opts.idempotencyKey) {
    const replayed = await replayIdempotentRequest(c, access.tenantId, opts.idempotencyKey, idempotencyStore, idempotencyFingerprint);
    if (replayed) return { blocked: replayed };
  }

  clampMaxTokens(access, body);
  const hold = await holdCreditsForCall(access, body, { ...credit, pinnedModel: premiumGate.pinnedModel }, deps);
  if ('blocked' in hold) return hold;
  return { ...premiumGate, caps, idempotencyStore, idempotencyFingerprint, creditPolicy: credit.policy, creditHoldId: hold.creditHoldId };
}
