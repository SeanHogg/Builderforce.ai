import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';

/**
 * The relay's way back into the API, as the connected host.
 *
 * The ONE place `AgentHostRelayDO` talks to the Worker: base-URL resolution, the host
 * Bearer, the "no identity yet" guard and best-effort error reporting were copied into five
 * `persist*` methods, so a fix to any of them reached exactly one caller.
 */

export interface HostIdentity {
  agentHostId: number;
  apiKey: string;
}

export interface HostApiClient {
  /** POST `body` to one of this host's endpoints (`/api/agent-hosts/:id<suffix>`). */
  call(suffix: string, body: unknown, operation: string): Promise<void>;
  /**
   * Forward a `remote.result` frame to the SOURCE host's relay, so its
   * `AgentHostLinkRelayService` can resolve the pending `dispatchToRemoteAgentHost()` call.
   * Addressed to another host, so it is not a {@link call}.
   */
  forwardRemoteResult(msg: RemoteResultFrame): Promise<void>;
}

export interface RemoteResultFrame {
  taskCorrelationId?: string;
  fromAgentHostId?: string | number;
  result?: string;
  status?: string;
  error?: string | null;
}

/** Prefer the SELF_URL binding, fall back to the production API. */
function baseUrlOf(env: unknown): string {
  return (env as Partial<{ SELF_URL: string }>).SELF_URL ?? 'https://api.builderforce.ai';
}

export function createHostApiClient(deps: {
  env: unknown;
  identity: () => HostIdentity | null;
  reportError: DurableErrorReporter;
}): HostApiClient {
  const headers = (key: string) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${key}` });

  return {
    async call(suffix, body, operation) {
      const who = deps.identity();
      if (!who) return;
      try {
        await fetch(`${baseUrlOf(deps.env)}/api/agent-hosts/${who.agentHostId}${suffix}`, {
          method: 'POST',
          headers: headers(who.apiKey),
          body: JSON.stringify(body),
        });
      } catch (error) {
        // Best-effort: a failed write must not crash the relay, but it is reported.
        deps.reportError(error, { operation });
      }
    },

    async forwardRemoteResult(msg) {
      const who = deps.identity();
      const fromId = msg.fromAgentHostId ? String(msg.fromAgentHostId) : null;
      if (!who || !fromId) return;
      try {
        await fetch(`${baseUrlOf(deps.env)}/api/agent-hosts/${fromId}/relay-result`, {
          method: 'POST',
          headers: headers(who.apiKey),
          body: JSON.stringify({
            type: 'remote.result',
            taskCorrelationId: msg.taskCorrelationId,
            fromAgentHostId: who.agentHostId,
            result: msg.result,
            status: msg.status,
            error: msg.error,
          }),
        });
      } catch (error) {
        deps.reportError(error, { operation: 'persistRemoteResult' });
      }
    },
  };
}
