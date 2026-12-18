/**
 * AgentHostStageDispatcher — pushes a agentHost-reachable (local/cloud/remote) dispatch to
 * a BuilderForce Agents runtime via the AGENT_HOST_RELAY Durable Object, mirroring the dispatch
 * pattern in runtimeRoutes.ts. Browser dispatches never reach here (the
 * coordinator leaves them `pending` for a browser pull worker).
 *
 * The relay binding is OPTIONAL: when unbound (e.g. local dev / tests) dispatch
 * returns not-accepted so the coordinator records the dispatch as failed instead
 * of hanging — the ticket then routes to needs_attention rather than silently
 * advancing.
 */
import type { DispatchLite } from './coordinatorStore';
import type { StageDispatcher } from './SwimlaneCoordinator';
import type { DispatchHostRefusal } from './dispatchWriteScope';
import { errorMessageOf } from '../../domain/shared/errors';

/** Minimal shape of the AGENT_HOST_RELAY Durable Object namespace we use. */
export interface AgentHostRelayNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: string, init?: RequestInit): Promise<Response> };
}

export class AgentHostStageDispatcher implements StageDispatcher {
  constructor(
    private readonly relay: AgentHostRelayNamespace | undefined,
    /** Refuses a dispatch no host may run (a write-scoped ticket, `dispatchWriteScope.ts`). Absent → none refused. */
    private readonly refusal?: DispatchHostRefusal,
  ) {}

  /** Why `d` may not be handed to a host or a pull worker, or null. Asked by the claim door too. */
  async hostRefusal(d: DispatchLite): Promise<string | null> {
    return this.refusal ? this.refusal(d) : null;
  }

  async dispatch(d: DispatchLite): Promise<{ accepted: boolean; externalRef?: string; error?: string }> {
    const refused = await this.hostRefusal(d);
    if (refused) return { accepted: false, error: refused };
    if (!this.relay) {
      return { accepted: false, error: 'AGENT_HOST_RELAY not bound — no agentHost runtime available for dispatch.' };
    }
    // Route by the target encoded into the dispatch role (remote:<agentHost>:<role>),
    // falling back to the explicit target column.
    const agentHostTarget = parseAgentHostTarget(d.role) ?? d.target ?? 'default';
    try {
      const stub = this.relay.get(this.relay.idFromName(String(agentHostTarget)));
      const res = await stub.fetch('https://agentHost/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'agent_dispatch',
          dispatchId: d.id,
          ticketRunId: d.ticketRunId,
          taskId: d.taskId,
          role: d.role,
          model: d.model,
          input: d.input,
        }),
      });
      if (!res.ok) {
        return { accepted: false, error: `agentHost relay returned ${res.status}` };
      }
      return { accepted: true, externalRef: d.id };
    } catch (err) {
      return { accepted: false, error: errorMessageOf(err) };
    }
  }
}

/** Extract `<agentHost>` from a `remote:<agentHost>:<role>` encoded role, if present. */
export function parseAgentHostTarget(role: string): string | null {
  const m = role.match(/^remote:([^:]+):/);
  return m?.[1] ?? null;
}
