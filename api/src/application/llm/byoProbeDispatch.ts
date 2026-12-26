/**
 * ONE probe dispatch, classified — the shared core behind every BYO "is this actually
 * working?" button and sweep. Carved out of `byoCredentialHealth`.
 */
import {
  newTraceId,
  type ChatCompletionRequest,
  type LlmProxyService,
} from './LlmProxyService';
import { alertHealthStatus } from './providerKeyHealth';
import { CASCADE_STATUSES, type UpstreamDiagnostic } from './vendors/types';
import type { ProviderAuthAlert } from './providerAuthAlerts';
import type { TenantLlmCredentials } from './tenantProviderKeyService';

/**
 * The redacted, copy-pasteable evidence for ONE failed probe.
 *
 * Exists because "test it and tell me what happened" and "give me something I can send
 * the provider" are different asks, and the second one was unanswerable: the operator
 * saw prose, while the endpoint, the provider's own request id, and whether an EDGE
 * refused the call before the key was read were all discarded inside the cascade. That
 * gap is what stalled the Kimi Code hosted-integration submission, whose checklist asks
 * for exactly these fields (`docs/partnerships/kimi-code-hosted-integration-request.md`).
 *
 * Everything here is safe to paste into a partner ticket: no credential, no prompt, no
 * request body — see {@link UpstreamDiagnostic} for the header allowlist.
 */
export interface ProbeDiagnostic extends UpstreamDiagnostic {
  /** The gateway trace id for this probe, so an operator's ticket and our own logs
   *  name the same request. */
  traceId: string;
  /** The model id the probe pinned. */
  model: string;
}

export interface ProbeOptions {
  /** Pre-resolved credential set, so a caller probing several providers for one tenant
   *  resolves it ONCE instead of per provider — the sweep does exactly that. */
  creds?: TenantLlmCredentials;
  /** Whether a newly-raised alert also NOTIFIES the workspace's admins (default `true`).
   *  The daily sweep passes `false` and sends one batched mail covering every provider it
   *  found broken, so a workspace whose whole account set lapsed overnight gets a single
   *  message instead of one per provider. The alert is still recorded either way. */
  notify?: boolean;
  /** The person running the probe, whose own agent host may then carry it (`egressHosts.ts`).
   *  Absent for the sweep, which has no person behind it. */
  callerUserId?: string | null;
}

/** Cap on the upstream error text carried into a verdict / email. Enough to include a
 *  provider's own diagnostic, bounded so a raw HTML error page can't bloat a KV value. */
const MAX_ERROR_CHARS = 1000;

/**
 * 64 rather than a handful: the OpenAI Responses surface rejects a `max_output_tokens`
 * under 16, and a reasoning model spends its first tokens on reasoning, so too small a
 * budget fails a healthy credential.
 */
const PROBE_MAX_TOKENS = 64;

/** Pull the most useful message out of an upstream error body without trusting its shape. */
function upstreamMessage(payload: string): string {
  const bounded = payload.slice(0, MAX_ERROR_CHARS);
  try {
    const parsed = JSON.parse(payload) as { error?: { message?: string } | string; message?: string };
    const extracted = typeof parsed.error === 'string' ? parsed.error : parsed.error?.message ?? parsed.message;
    return (extracted ?? bounded).slice(0, MAX_ERROR_CHARS);
  } catch {
    return bounded;
  }
}

/**
 * ONE probe dispatch, classified — the shared core behind every "is this actually working?"
 * button and sweep.
 *
 * It exists so the PROVIDER probe ({@link probeByoProvider}) and the OpenRouter CONNECTION
 * probe ({@link probeOpenRouterConnection}) cannot drift: the request shape (a strict pin, so
 * the verdict is about the credential under test and not about whatever the cascade would
 * have fallen back to), the way an upstream failure is turned into readable text, and the
 * classification into an owner-actionable alert are defined exactly once. When those lived in
 * one probe only, the second surface reported a bare "failed" for a failure the first would
 * have explained.
 */
export interface ProbeDispatch<A> {
  ok: boolean;
  /** The id the gateway actually dispatched (a strict pin, so normally the requested one). */
  resolvedModel: string;
  /** The status the UPSTREAM returned, not the gateway's rolled-up envelope — the 502 the
   *  model provider sent, rather than the 429/503 the cascade wrapper reports. */
  upstreamStatus: number;
  /** Human-readable failure detail — absent on success. */
  error?: string;
  /** Redacted upstream evidence, when the attempt actually reached a response. */
  diagnostic?: ProbeDiagnostic;
  /** True when the failure is the transient class (429 without a capacity marker, 5xx,
   *  timeout): the credential was ACCEPTED and something downstream of it broke. The
   *  distinction IS the verdict — "your key is dead" and "the model provider had a bad
   *  minute" demand opposite reactions, and collapsing them into "failed" is how a working
   *  connection gets reported as broken. */
  retryable: boolean;
  /** The owner-actionable alert this failure classifies to, when it is one. `undefined` for
   *  a transient blip, which must never paint a card red or mail anyone. */
  alert?: A;
  /** The GATEWAY's own reason for refusing to dispatch, when it never reached an upstream
   *  ({@link strictUnavailableReason}). A different class of answer entirely: nothing was
   *  sent, so no alert is owed against the credential and a retry cannot change it. */
  gatewayReason?: string;
}

/**
 * The `details.reason` of a strict-pin `model_unavailable` envelope, or null for any other
 * body. Read rather than pattern-matched on prose because the reason is the machine-readable
 * half the gateway put there for exactly this: a probe must not tell an owner their key was
 * refused by a provider that was never contacted.
 */
function strictUnavailableReason(payload: string): string | null {
  try {
    const parsed = JSON.parse(payload) as { code?: string; details?: { reason?: string } };
    return parsed.code === 'model_unavailable' ? parsed.details?.reason ?? null : null;
  } catch {
    return null;
  }
}

/** How a caller turns one failed attempt into its own alert shape — a provider alert or a
 *  connection alert. Passed in (rather than hard-coded) because the ATTEMPT-walking rule
 *  below is the part worth sharing; whose account it belongs to is the caller's business. */
type ProbeClassifier<A> = (vendor: string, status: number, detail: string) => A | null;

/**
 * One extra attempt for a TRANSIENT failure, and only for a transient one.
 *
 * A strict pin makes a single attempt by design — that is what keeps the verdict about the
 * credential under test rather than about whatever the cascade fell back to. The cost is that
 * one flaky upstream response becomes a red card for a connection that works: observed live,
 * where a `<org>/kimi-k3` probe rode the tenant's own key, reached OpenRouter, was
 * billed, and came back 502 from the model provider.
 *
 * Exactly one retry, and never on a rejected credential: re-sending a 401/403 cannot change
 * the answer and would spend the owner's money twice to learn nothing.
 */
const PROBE_RETRY_DELAY_MS = 300;

export async function dispatchProbe<A>(
  service: LlmProxyService,
  model: string,
  classify: ProbeClassifier<A>,
): Promise<ProbeDispatch<A>> {
  const first = await attemptProbe(service, model, classify);
  if (first.ok || !first.retryable) return first;
  await new Promise((resolve) => setTimeout(resolve, PROBE_RETRY_DELAY_MS));
  return attemptProbe(service, model, classify);
}

async function attemptProbe<A>(
  service: LlmProxyService,
  model: string,
  classify: ProbeClassifier<A>,
): Promise<ProbeDispatch<A>> {
  const body: ChatCompletionRequest = {
    model, modelStrict: true, max_tokens: PROBE_MAX_TOKENS,
    messages: [{ role: 'user', content: 'Reply OK.' }],
  };
  const traceId = newTraceId();
  const result = await service.complete(body, undefined, traceId);
  if (result.response.status < 400) {
    return { ok: true, resolvedModel: result.resolvedModel, upstreamStatus: result.response.status, retryable: false };
  }

  const payload = await result.response.clone().text();
  const message = upstreamMessage(payload);

  // The gateway refused to dispatch because this vendor is only reachable from the
  // tenant's own runtime and none is connected. No request was made, so there is no
  // upstream verdict to report, nothing to alert on, and nothing a retry could change —
  // returning early is what keeps a valid key off the "your integration broke" path.
  const gatewayReason = strictUnavailableReason(payload);
  if (gatewayReason === 'local_egress_required') {
    return { ok: false, resolvedModel: result.resolvedModel, upstreamStatus: 0, error: message, retryable: false, gatewayReason };
  }
  // The ATTEMPT is the source of truth, not the envelope. A retryable failure collapses into
  // the gateway's cascade summary ("AI vendor cascade exhausted (1 attempts: …)") — which
  // states our routing internals at an operator who needed the provider's own status, and
  // prints the internal `<vendor>/<ref>` form as `openrouter/openrouter/moonshotai/kimi-k3`.
  // A strict pin has exactly ONE attempt, so read the real status and detail straight off it
  // and keep the envelope prose only as a fallback.
  const attempt = result.failovers?.[0];
  const upstreamStatus = attempt?.code ?? result.response.status;
  const error = attempt?.detail?.trim() || message || `upstream HTTP ${upstreamStatus}`;

  const alert = (result.failovers ?? []).reduce<A | null>(
    (found, f) => found ?? classify(f.vendor, f.code, f.detail ?? message),
    null,
  ) ?? classify(result.resolvedVendor, result.response.status, message);

  // A strict pin makes ONE attempt, so `failovers[0]` is the call that actually happened
  // and its diagnostic is the evidence for it. Absent when the failure predates a response
  // (timeout, network, a gateway-side refusal) — there is nothing to correlate then.
  const diagnostic: ProbeDiagnostic | undefined = attempt?.diagnostic
    ? { ...attempt.diagnostic, traceId, model: result.resolvedModel }
    : undefined;

  return {
    ok: false,
    resolvedModel: result.resolvedModel,
    upstreamStatus,
    error,
    // An alert means the OWNER can act (rejected / unentitled / out of budget) — never a
    // transient. Anything else in the failing range is the upstream having a bad minute.
    retryable: !alert && isTransientProbeStatus(upstreamStatus),
    ...(alert ? { alert } : {}),
    ...(diagnostic ? { diagnostic } : {}),
  };
}

/** Statuses that mean "the credential was accepted and something downstream of it broke" —
 *  the gateway's own cascade set, so the probe and the router agree on what is transient.
 *  `0` is the no-response/timeout case, which is equally not the credential's fault. */
function isTransientProbeStatus(status: number): boolean {
  return status === 0 || CASCADE_STATUSES.has(status);
}

/**
 * The status a FAILED dispatch reports: a transient is `upstream_error`, a classified
 * owner-actionable failure reads exactly as the card's own alert does
 * ({@link alertHealthStatus}), and only a failure that is neither stays `failed`.
 */
export function probeFailureStatus<A extends { reason: ProviderAuthAlert['reason'] }>(
  outcome: Pick<ProbeDispatch<A>, 'retryable' | 'alert'>,
): 'upstream_error' | 'capacity' | 'needs_attention' | 'failed' {
  if (outcome.retryable) return 'upstream_error';
  return outcome.alert ? alertHealthStatus(outcome.alert) : 'failed';
}
