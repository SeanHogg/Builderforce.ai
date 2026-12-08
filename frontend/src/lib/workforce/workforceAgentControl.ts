/**
 * STEER AND CANCEL a WORKFORCE agent from the room's station. A workforce runs in this tab (`browserWorkforces`), not in the
 * server's run store, so the station's server tools (`runtime.agents.steer` / `.cancel`, `lib/canvas/agentRunControl`) never
 * reach it. These controls go to the workforce itself: steer hands the agent the direction as its next task (`assign`),
 * cancel cancels its queued and running work (`cancelAgent`). The one place a station maps a control onto a workforce.
 */
import type { Workforce } from '@builderforce/agent-workforce';
import type { AgentRunControl } from '@/lib/canvas/agentRunControl';

export type WorkforceControlResult = { ok: true } | { ok: false; error: string };

export function runWorkforceAgentControl(
  control: AgentRunControl,
  args: { agentId: string; message?: string },
  workforce: Pick<Workforce, 'assign' | 'cancelAgent'>,
): WorkforceControlResult {
  if (control === 'steer') {
    const direction = args.message?.trim() ?? '';
    if (!direction) return { ok: false, error: 'A direction is needed.' };
    const assigned = workforce.assign(args.agentId, direction, 'person');
    return assigned.ok ? { ok: true } : { ok: false, error: assigned.error };
  }
  return workforce.cancelAgent(args.agentId) ? { ok: true } : { ok: false, error: 'Nothing of this agent is running or queued.' };
}
