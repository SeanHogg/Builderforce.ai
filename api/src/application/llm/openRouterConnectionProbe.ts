/**
 * Probe a tenant's OpenRouter CONNECTIONS and persist the verdict. Carved out of
 * `byoCredentialHealth`.
 */
import type { Env } from '../../env';
import { reportedFallback } from '../observability/caughtErrorReporter';
import { llmProxyForPlan } from './LlmProxyService';
import { alertHealthStatus } from './providerKeyHealth';
import {
  connectionModelRef,
  listOpenRouterConnections,
  resolveOpenRouterConnectionKeys,
} from './openRouterConnectionService';
import {
  clearConnectionAuthAlert,
  connectionAlertFromFailure,
  loadConnectionAuthAlert,
  recordConnectionAuthAlert,
  type ConnectionAuthAlert,
} from './providerAuthAlerts';
import { raiseConnectionAuthAlert } from './byoCredentialAlerting';
import {
  dispatchProbe,
  probeFailureStatus,
  type ProbeDiagnostic,
  type ProbeDispatch,
  type ProbeOptions,
} from './byoProbeDispatch';

/**
 * The probe's verdict for ONE named OpenRouter connection (migration 0382).
 *
 * Separate from {@link ByoProbeResult} because a connection is a different unit of account:
 * it is keyed by numeric id rather than a provider, and it can be MANAGED-keyed, in which
 * case what is under test is "do these model ids still route", not "is the tenant's
 * credential good". `ownKey` is what tells the two apart in the operator-facing copy.
 */
interface OpenRouterConnectionProbeResult {
  connectionId: number;
  ok: boolean;
  /** `ready` on success, else a short machine status the UI localizes.
   *
   *  `key_unresolved` — the connection claims a key that could not be applied to any of its
   *  models (it no longer decrypts, or every one of its ids is already claimed by a
   *  HIGHER-precedence connection), which is exactly the case where a green verdict would
   *  have been a lie about which account pays.
   *
   *  `upstream_error` — the key WORKED: OpenRouter accepted it and the model provider then
   *  errored (a 502 from Moonshot, say). Nothing about the registration is wrong, so calling
   *  this "failed" sends the owner to re-enter a key that is fine. */
  status: 'ready' | 'not_found' | 'no_test_model' | 'key_unresolved' | 'upstream_error' | 'capacity' | 'needs_attention' | 'failed';
  /** The bare OpenRouter id the probe pinned (absent when it never got that far). */
  model?: string;
  /** Models OpenRouter refused for a model/account usage limit while another selected
   *  model remained usable. These are model-level routing failures; they must not turn the
   *  whole connection into a disabled account unless every selected model appears here. */
  limitedModels?: string[];
  /** True when the dispatch rode the tenant's OWN OpenRouter key rather than ours. */
  ownKey: boolean;
  upstreamStatus?: number;
  error?: string;
  /** The persisted owner-actionable alert, when the failure was one. */
  alert?: ConnectionAuthAlert;
  /** Redacted upstream evidence for a failed probe — see {@link ProbeDiagnostic}. Same
   *  shape as the provider probe's: both ride the one `dispatchProbe`, so a connection
   *  failure is as reportable to a provider as a provider failure is. */
  diagnostic?: ProbeDiagnostic;
  checkedAt: string;
}

/**
 * Probe ONE OpenRouter connection by dispatching a tiny strict-pinned request down the same
 * path a real completion takes — the connection's own model list, on the connection's own
 * key when it has one — and persist the verdict.
 *
 * Why the proxy is built from `[connection]` alone rather than the tenant's whole credential
 * set: a test must answer a question about THIS registration. Seeded with every connection,
 * a cascade could satisfy the request from a different one (or from a connected provider) and
 * report green for a registration that serves nothing — the exact failure mode the provider
 * probe's strict pin exists to prevent.
 *
 * Side effects mirror {@link probeByoProvider} exactly, on the connection half of the alert
 * keyspace: an owner-actionable failure records (and, unless suppressed, mails) an alert so
 * the Integrations card stops claiming the registration is fine; a success clears any stale
 * one; a transient blip leaves the prior verdict alone rather than flapping the UI.
 */
export async function probeOpenRouterConnection(
  env: Env,
  tenantId: number,
  connectionId: number,
  opts: Pick<ProbeOptions, 'notify'> = {},
): Promise<OpenRouterConnectionProbeResult> {
  const notify = opts.notify ?? true;
  const checkedAt = new Date().toISOString();
  const now = Date.parse(checkedAt);
  const connections = await listOpenRouterConnections(env, tenantId);
  const connection = connections.find((c) => c.id === connectionId);
  if (!connection) return { connectionId, ok: false, status: 'not_found', ownKey: false, checkedAt };
  if (connection.models.length === 0) {
    return { connectionId, ok: false, status: 'no_test_model', ownKey: connection.hasKey, checkedAt };
  }
  const raise = (alert: ConnectionAuthAlert, detail: string) => notify
    ? raiseConnectionAuthAlert(env, tenantId, alert, connection.label, detail).then(() => undefined)
    : recordConnectionAuthAlert(env, tenantId, alert);

  // Restrict the key map to THIS connection's ids. `resolveOpenRouterConnectionKeys` returns
  // the tenant-wide routing truth (first connection to claim a model owns it), so narrowing
  // it here is what makes "tested on my key" mean the key of the connection under test.
  let modelKeys: Record<string, string> = {};
  if (connection.hasKey) {
    const resolved = await resolveOpenRouterConnectionKeys(env, tenantId);
    modelKeys = Object.fromEntries(
      connection.models.filter((m) => resolved[m]).map((m) => [m, resolved[m]!]),
    );
    if (Object.keys(modelKeys).length === 0) {
      // 100% owner-actionable and nothing was ever sent upstream — the same shape the
      // provider probe gives an unresolvable credential, so it alerts rather than being
      // reported as a bare "could not run".
      const error = 'The saved OpenRouter key could not be applied to any model in this connection — '
        + 're-enter the key, or check whether a higher-priority connection already claims these models.';
      const alert: ConnectionAuthAlert = { connectionId, reason: 'unresolved', status: 0, vendor: 'openrouter', at: now };
      await raise(alert, error);
      return { connectionId, ok: false, status: 'key_unresolved', ownKey: true, error, alert, checkedAt };
    }
  }

  // A keyed connection may have models shadowed by a higher-priority registration. Test only
  // ids that THIS connection's key really serves; falling through to a shadowed id would
  // silently verify it on Builderforce's managed key.
  const candidates = connection.hasKey
    ? connection.models.filter((model) => !!modelKeys[model])
    : connection.models;
  const ownKey = connection.hasKey;
  const service = llmProxyForPlan(env, 'free', false, {
    disablePaidOverflow: true,
    openRouterConnections: [connection],
    ...(Object.keys(modelKeys).length ? { openRouterModelKeys: modelKeys } : {}),
  });
  const limitedModels: string[] = [];
  let lastFailure: { bare: string; outcome: ProbeDispatch<ConnectionAuthAlert> } | null = null;

  for (const bare of candidates) {
    const outcome = await dispatchProbe(service, connectionModelRef(bare), (vendor, status, detail) =>
      connectionAlertFromFailure(connectionId, vendor, status, detail, now));

    if (outcome.ok) {
      // One usable model means the CONNECTION is usable. Keep the limited ids in the
      // verdict so the operator can see why routing skipped them, but clear the old
      // connection-wide alert and leave the remaining models available to the cascade.
      await clearConnectionAuthAlert(env, tenantId, connectionId);
      return {
        connectionId, ok: true, status: 'ready', model: bare, ownKey,
        upstreamStatus: outcome.upstreamStatus,
        ...(limitedModels.length ? { limitedModels } : {}),
        checkedAt,
      };
    }

    lastFailure = { bare, outcome };
    if (outcome.alert?.reason === 'capacity') {
      limitedModels.push(bare);
      continue;
    }

    // Rejected/unentitled credentials are connection-wide, not model limiters. Stop after
    // one request; trying every selected model would spend money to repeat the same answer.
    if (outcome.alert) {
      await raise(outcome.alert, outcome.error ?? '');
      return {
        connectionId, ok: false, status: alertHealthStatus(outcome.alert), model: bare, ownKey,
        upstreamStatus: outcome.upstreamStatus,
        ...(outcome.error ? { error: outcome.error } : {}),
        alert: outcome.alert,
        ...(outcome.diagnostic ? { diagnostic: outcome.diagnostic } : {}),
        checkedAt,
      };
    }
    // A model-provider outage can also be bypassed by the next configured model. Continue
    // walking; if none work, report the last transient without disabling the connection.
  }

  const failed = lastFailure!;
  const allModelsLimited = limitedModels.length === candidates.length;
  if (allModelsLimited && failed.outcome.alert) {
    await raise(failed.outcome.alert, failed.outcome.error ?? '');
  }
  return {
    connectionId, ok: false,
    status: allModelsLimited ? probeFailureStatus(failed.outcome) : 'upstream_error',
    model: failed.bare, ownKey, upstreamStatus: failed.outcome.upstreamStatus,
    ...(limitedModels.length ? { limitedModels } : {}),
    ...(failed.outcome.error ? { error: failed.outcome.error } : {}),
    ...(allModelsLimited && failed.outcome.alert ? { alert: failed.outcome.alert } : {}),
    ...(failed.outcome.diagnostic ? { diagnostic: failed.outcome.diagnostic } : {}),
    checkedAt,
  };
}

/**
 * Probe every OpenRouter connection a tenant holds, reporting the PRIOR alert alongside each
 * verdict so the daily sweep can act on the transition rather than the state — the same
 * contract {@link probeTenantByoProviders} follows, and the reason a registration that has
 * been broken (and already reported) for a week stays email-quiet.
 *
 * Sequential for the same reason: each probe is a real upstream call, and a burst of parallel
 * ones against a single OpenRouter account is a good way to earn a rate limit that then looks
 * like a broken credential.
 */
export async function probeTenantOpenRouterConnections(
  env: Env,
  tenantId: number,
  opts: Pick<ProbeOptions, 'notify'> = {},
): Promise<Array<{ result: OpenRouterConnectionProbeResult; label: string; previousAlert: ConnectionAuthAlert | null }>> {
  const connections = await listOpenRouterConnections(env, tenantId);
  const out: Array<{ result: OpenRouterConnectionProbeResult; label: string; previousAlert: ConnectionAuthAlert | null }> = [];
  for (const connection of connections) {
    const previousAlert = await loadConnectionAuthAlert(env, tenantId, connection.id)
      .catch(reportedFallback(null, {
        source: 'application/llm/openRouterConnectionProbe.ts', operation: 'loadPreviousAlert', context: { tenantId, connectionId: connection.id },
      }));
    const result = await probeOpenRouterConnection(env, tenantId, connection.id, opts)
      .catch((err): OpenRouterConnectionProbeResult => ({
        connectionId: connection.id, ok: false, status: 'failed', ownKey: connection.hasKey,
        error: err instanceof Error ? err.message : 'probe failed',
        checkedAt: new Date().toISOString(),
      }));
    out.push({ result, label: connection.label, previousAlert });
  }
  return out;
}
