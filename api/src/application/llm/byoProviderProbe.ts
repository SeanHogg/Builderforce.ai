/**
 * Probe a tenant's connected BYO PROVIDERS on their own credential and persist the
 * verdict. Carved out of `byoCredentialHealth`.
 */
import type { Env } from '../../env';
import { llmProxyForPlan, byoAutoSeedModels } from './LlmProxyService';
import { byoModelsFor } from './byoModelRouting';
import { reportedFallback } from '../observability/caughtErrorReporter';
import { onlyUntrustedHostsOnline } from './egressHosts';
import { buildHostEgress } from './hostEgress';
import {
  byoVendorIdFor,
  providersFromCredentials,
  resolveTenantLlmCredentials,
  resolvedAuthTypeFor,
  type ByoUnresolvedReason,
  type LlmProvider,
  type TenantLlmCredentials,
} from './tenantProviderKeyService';
import {
  clearProviderAuthAlert,
  loadProviderAuthAlert,
  providerAlertFromFailure,
  recordProviderAuthAlert,
  type ProviderAuthAlert,
} from './providerAuthAlerts';
import { raiseProviderAuthAlert } from './byoCredentialAlerting';
import { dispatchProbe, probeFailureStatus, type ProbeDiagnostic, type ProbeOptions } from './byoProbeDispatch';

/**
 * The probe's verdict for one tenant+provider.
 *
 * `ok` is the ONLY field a caller should branch on for "is this working". `alert` is
 * non-null exactly when the failure is one the OWNER can act on — a rejected credential,
 * an unentitled plan, an exhausted budget — and it is what got persisted. A failure with
 * `ok: false` and `alert: null` is a transient upstream blip (429 without a capacity
 * marker, 5xx, timeout): worth showing to someone who just clicked Test, never worth
 * emailing about or painting the card red over.
 */
interface ByoProbeResult {
  provider: LlmProvider;
  ok: boolean;
  /** `ready` on success, else a short machine status the UI localizes: the unresolved
   *  reason, `not_connected`, `no_test_model`, `upstream_error` (the credential was
   *  accepted and the model provider broke — NOT the owner's problem to fix),
   *  `local_egress_required` (this provider is only reachable from the tenant's OWN
   *  machine and none is connected — the credential was never even presented, so it is
   *  emphatically NOT a verdict on the key), or `failed`. */
  status: 'ready' | 'not_connected' | 'no_test_model' | 'upstream_error' | 'local_egress_required' | 'capacity' | 'needs_attention' | 'failed' | ByoUnresolvedReason;
  /** The model the probe pinned (absent when it never got that far). */
  model?: string;
  /** Upstream HTTP status, when a request was actually made. */
  upstreamStatus?: number;
  /** Human-readable failure detail — the upstream's own message where available. */
  error?: string;
  /** The persisted owner-actionable alert, when the failure was one. */
  alert?: ProviderAuthAlert;
  /** Redacted upstream evidence for a failed probe — see {@link ProbeDiagnostic}. */
  diagnostic?: ProbeDiagnostic;
  checkedAt: string;
}

/**
 * The model this account actually LEADS with — the same seed BYO flagship routing picks,
 * on the route its auth type dispatches through. Falls back to any catalog model served by
 * the provider's vendor so a provider with no designated flagship is still testable.
 */
export function probeModelFor(provider: LlmProvider, creds: TenantLlmCredentials): string | null {
  const authType = resolvedAuthTypeFor(provider, creds);
  // The tenant's own first choice when they selected models — a green probe on a flagship
  // they never route to would prove nothing about the model their agents actually run.
  return byoAutoSeedModels(new Set([byoVendorIdFor(provider, authType)]), {
    agentic: false,
    ...(creds.byoSelectedModels ? { selectedModels: creds.byoSelectedModels } : {}),
  })[0]
    ?? byoModelsFor([{ provider, authType, priority: null }])[0]?.id
    ?? null;
}

/**
 * Probe ONE connected provider on the tenant's own credential and persist the verdict.
 *
 * Side effects are the point — this is the write path for credential health:
 *   • an owner-actionable failure records a {@link ProviderAuthAlert} (so the Integrations
 *     card stops claiming the account is fine);
 *   • a success CLEARS any stale alert (an account fixed out of band goes green again
 *     without anyone having to dismiss anything).
 * A transient failure does neither: it leaves the prior verdict untouched rather than
 * flapping the UI (and the cron's email) on a rate limit.
 *
 * `creds` is accepted so a caller probing several providers for one tenant resolves the
 * credential set ONCE instead of per provider — the cron does exactly that.
 */
export async function probeByoProvider(
  env: Env,
  tenantId: number,
  provider: LlmProvider,
  opts: ProbeOptions = {},
): Promise<ByoProbeResult> {
  const notify = opts.notify ?? true;
  const callerUserId = opts.callerUserId ?? null;
  const raise = (alert: ProviderAuthAlert, detail: string) => notify
    ? raiseProviderAuthAlert(env, tenantId, alert, detail).then(() => undefined)
    : recordProviderAuthAlert(env, tenantId, alert);
  const resolved = opts.creds ?? await resolveTenantLlmCredentials(env, tenantId);
  const checkedAt = new Date().toISOString();
  const now = Date.parse(checkedAt);

  // Configured but not resolvable (revoked / expired / undecryptable / stored under
  // another workspace): nothing to send upstream, and it is 100% owner-actionable, so it
  // records an alert of its own rather than being reported as a bare "could not run".
  // This is the case `configured`/`usable` already knew about but nothing ever ESCALATED.
  if (!providersFromCredentials(resolved).includes(provider)) {
    const reason = resolved.unresolvedReasons[provider];
    if (!reason) {
      // Not connected at all — no credential to judge, so no alert either way.
      return { provider, ok: false, status: 'not_connected', checkedAt };
    }
    // Base vendor id, not the auth-type-aware one: the credential did not resolve, so the
    // resolved auth type is unknowable here. `unresolved` remediation is the same for both
    // shapes ("reconnect this provider"), and the base id still maps back through
    // `providerForVendor`, which is all any consumer reads it for.
    const alert: ProviderAuthAlert = { provider, reason: 'unresolved', status: 0, vendor: byoVendorIdFor(provider, 'api_key'), at: now };
    const detail = `Stored credential could not be used (${reason}).`;
    await raise(alert, detail);
    return { provider, ok: false, status: reason, alert, checkedAt };
  }

  const model = probeModelFor(provider, resolved);
  if (!model) return { provider, ok: false, status: 'no_test_model', checkedAt };

  // The probe must ride the SAME egress a real completion would, or it becomes a test
  // of a path nobody uses: Kimi Code answers the Worker with an edge 403 and the
  // tenant's own runtime with a real reply, so a probe that skipped local egress would
  // paint a working connection red on every sweep.
  const service = llmProxyForPlan(env, 'free', false, {
    disablePaidOverflow: true,
    anthropicOAuthToken: resolved.anthropicOAuthToken,
    openaiCodexAuth: resolved.openaiCodexAuth,
    xaiOAuthToken: resolved.xaiOAuthToken,
    tenantVendorKeys: resolved.vendorKeys,
    hostEgress: await buildHostEgress(env, tenantId, callerUserId),
    // Deliberately NOT passing `byoAlertedVendors`: this proxy IS the probe that
    // decides whether an alert should clear, so demoting the vendor it is testing
    // would make the check self-fulfilling. The probe pins one model anyway, so seed
    // order is irrelevant here.
    byoVendorPriority: resolved.vendorPriority,
  });
  const outcome = await dispatchProbe(service, model, (vendor, status, detail) =>
    providerAlertFromFailure(vendor, status, detail, now));

  if (outcome.ok) {
    await clearProviderAuthAlert(env, tenantId, provider);
    return { provider, ok: true, status: 'ready', model: outcome.resolvedModel, upstreamStatus: outcome.upstreamStatus, checkedAt };
  }

  // Unreachable-from-here, not broken. Leave any existing alert exactly as it was: this
  // probe learned nothing about the credential, so neither raising nor clearing would be
  // honest, and the status carries the real remedy (connect a runtime, or have a manager
  // register the one that is online).
  if (outcome.gatewayReason === 'local_egress_required') {
    const untrusted = await onlyUntrustedHostsOnline(env, tenantId, callerUserId);
    return { provider, ok: false, status: untrusted ? 'host_not_trusted' : 'local_egress_required', model, checkedAt };
  }

  // Raise (not just record): a probe is often the FIRST observation of a breakage, and
  // the owner should hear about it the moment anything notices — the Test button included.
  if (outcome.alert) await raise(outcome.alert, outcome.error ?? '');
  return {
    provider, ok: false, status: probeFailureStatus(outcome), model,
    upstreamStatus: outcome.upstreamStatus,
    ...(outcome.error ? { error: outcome.error } : {}),
    ...(outcome.alert ? { alert: outcome.alert } : {}),
    ...(outcome.diagnostic ? { diagnostic: outcome.diagnostic } : {}),
    checkedAt,
  };
}

/**
 * Probe every provider a tenant has CONNECTED, resolving their credentials once.
 *
 * Returns the prior alert alongside each verdict so a caller can act on the TRANSITION
 * rather than the state — that is what keeps the daily sweep email-quiet for an account
 * that has been broken (and already reported) for a week. Sequential on purpose: ≤8
 * providers, each a real upstream call on the owner's account, and a burst of parallel
 * probes against one account is a good way to earn a rate limit that then looks like a
 * credential failure.
 */
export async function probeTenantByoProviders(
  env: Env,
  tenantId: number,
  opts: Pick<ProbeOptions, 'notify'> = {},
): Promise<Array<{ result: ByoProbeResult; previousAlert: ProviderAuthAlert | null }>> {
  const creds = await resolveTenantLlmCredentials(env, tenantId);
  const out: Array<{ result: ByoProbeResult; previousAlert: ProviderAuthAlert | null }> = [];
  for (const provider of creds.configuredProviders) {
    const previousAlert = await loadProviderAuthAlert(env, tenantId, provider).catch(reportedFallback(null, {
      source: 'application/llm/byoProviderProbe.ts', operation: 'probeTenantByoProviders.previousAlert', context: { tenantId, provider },
    }));
    const result = await probeByoProvider(env, tenantId, provider, { creds, ...opts }).catch((err): ByoProbeResult => ({
      provider, ok: false, status: 'failed',
      error: err instanceof Error ? err.message : 'probe failed',
      checkedAt: new Date().toISOString(),
    }));
    out.push({ result, previousAlert });
  }
  return out;
}
