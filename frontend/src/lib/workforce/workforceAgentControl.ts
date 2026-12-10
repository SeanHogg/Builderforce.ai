/**
 * DIRECT, STEER AND CANCEL a WORKFORCE agent — the ONE control the room's station, the canvas Chat and the Brain's turn
 * share. A workforce runs in this tab (`browserWorkforces`), not in the server's run store, so the station's server tools
 * (`runtime.agents.steer` / `.cancel`, `lib/canvas/agentRunControl`) never reach it. These controls go to the workforce
 * itself:
 * - `directWorkforceAgent` hands an agent a person's request: `assign` when it is idle, a steer when it is busy (the same
 *   `assign`, which a busy agent takes after what it is doing).
 * - `directMentionedAgents` is that, for every workforce agent an `@agent` prompt names (Chat, and the Brain's turn).
 * - `runWorkforceAgentControl` is a station's Steer (→ `directWorkforceAgent`) and Cancel (`cancelAgent`).
 */
import type { Workforce } from '@builderforce/agent-workforce';
import type { AgentRunControl } from '@/lib/canvas/agentRunControl';
import { mentionedWorkforceAgents, type MentionableWorkforceAgent } from '@/lib/canvas/agentMentions';

export type WorkforceControlResult = { ok: true } | { ok: false; error: string };

/** What directing reads of a workforce: its assign, and its assignments (to tell a busy agent from an idle one). */
export type DirectableWorkforce = Pick<Workforce, 'assign' | 'assignments'>;

/** One directed agent: `assign` (it was idle) or `steer` (it was busy and takes this next), or why it refused. */
export type DirectedWorkforceAgent =
  | { agentId: string; ok: true; mode: 'assign' | 'steer' }
  | { agentId: string; ok: false; reason: string };

/** Whether the agent has work queued or running. */
export function workforceAgentBusy(workforce: Pick<Workforce, 'assignments'>, agentId: string): boolean {
  return workforce.assignments().some((entry) => entry.agentId === agentId && (entry.status === 'queued' || entry.status === 'running'));
}

/** Hand one agent a person's request: assigned when idle, a steer (taken after its current work) when busy. */
export function directWorkforceAgent(agentId: string, text: string, workforce: DirectableWorkforce): DirectedWorkforceAgent {
  const request = text.trim();
  if (!request) return { agentId, ok: false, reason: 'A direction is needed.' };
  const mode = workforceAgentBusy(workforce, agentId) ? 'steer' : 'assign';
  const assigned = workforce.assign(agentId, request, 'person');
  return assigned.ok ? { agentId, ok: true, mode } : { agentId, ok: false, reason: assigned.error };
}

/**
 * Direct every workforce agent the prompt names ("@research find …") with the whole prompt. A name that is no agent of
 * this workforce directs nothing; a prompt that names none returns `[]`.
 */
export function directMentionedAgents(
  prompt: string,
  agents: readonly MentionableWorkforceAgent[],
  control: DirectableWorkforce,
): DirectedWorkforceAgent[] {
  return mentionedWorkforceAgents(prompt, agents).map((agent) => directWorkforceAgent(agent.id, prompt, control));
}

/** A station's Steer (direct the agent) or Cancel (its queued and running work). */
export function runWorkforceAgentControl(
  control: AgentRunControl,
  args: { agentId: string; message?: string },
  workforce: DirectableWorkforce & Pick<Workforce, 'cancelAgent'>,
): WorkforceControlResult {
  if (control === 'steer') {
    const directed = directWorkforceAgent(args.agentId, args.message ?? '', workforce);
    return directed.ok ? { ok: true } : { ok: false, error: directed.reason };
  }
  return workforce.cancelAgent(args.agentId) ? { ok: true } : { ok: false, error: 'Nothing of this agent is running or queued.' };
}
