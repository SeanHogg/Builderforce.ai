/**
 * The web's ROSTER and one of its HAND-OFFS: the agents of the app's workforce running in THIS tab (`@builderforce/agent-workforce/browser`
 * via `publishedWorkforceFor`). A workforce agent takes an `assign` and settles with an output on the workforce's own event stream, so a
 * spawn_agent call to one can WAIT for its result and hand it to the run as the tool result: the shape the shared `runSpawnAgent` wants.
 *
 * Agents assigned to the project on the SERVER are not here: the agent-reply client answers a chat message with no result a run can wait on.
 */
import type { Workforce } from '@builderforce/agent-workforce';
import type { FlowHandOffResult, FlowRosterPort, LocalAgentOption } from '@seanhogg/builderforce-brain-embedded';
import { publishedWorkforceFor } from '@/lib/workforce/publishWorkforceRuns';

/** How long a spawn_agent call waits for a workforce agent before it answers with what it has (the agent keeps working). */
const WORKFORCE_HANDOFF_WAIT_MS = 10 * 60_000;

/** The workforce agents of the session's room, ready to take work. Empty when no workforce is launched there. */
export function workforceRosterPort(sessionId: string): FlowRosterPort {
  return {
    list: async (): Promise<readonly LocalAgentOption[]> => {
      const launched = publishedWorkforceFor(sessionId);
      if (!launched) return [];
      return launched.org.agents.map((agent) => ({ id: agent.id, label: agent.id, available: true, kind: 'workforce' as const, roles: [agent.role] }));
    },
  };
}

type Awaitable = Pick<Workforce, 'assign' | 'assignments' | 'cancelAgent'> & { events: Pick<Workforce['events'], 'subscribe'> };

const STOPPED_BY_PERSON = 'Stopped by the person.';

/** The terminal states of an assignment. */
const settled = (status: string): boolean => status === 'finished' || status === 'failed' || status === 'cancelled';

/**
 * Hand `agentId` the task and wait for it to settle: its output is the answer. Refused (ok false) when the workforce refuses the
 * assignment; a wait that runs out answers `running: true` with no output (the agent keeps working; its messages reach the chat).
 * A Stop (the signal) CANCELS the agent's work (`cancelAgent`: the workforce's own per-agent cancel; it has no per-assignment one) and
 * answers at once; a signal already aborted never assigns at all.
 */
export async function handOffToWorkforceAgent(
  workforce: Awaitable,
  agentId: string,
  task: string,
  options: { signal?: AbortSignal; waitMs?: number } = {},
): Promise<FlowHandOffResult> {
  if (options.signal?.aborted) return { ok: false, error: `${agentId} was not started: the run was stopped` };
  const assigned = workforce.assign(agentId, task, 'agent');
  if (!assigned.ok) return { ok: false, error: assigned.error };
  const entry = () => workforce.assignments().find((assignment) => assignment.id === assigned.assignmentId);
  const report = (): FlowHandOffResult => {
    const assignment = entry();
    if (!assignment || !settled(assignment.status)) return { ok: true, agent: agentId, running: true, note: 'The agent is still working; its messages arrive in the chat.' };
    if (assignment.status !== 'finished') return { ok: false, error: `${agentId} ${assignment.status}${assignment.error ? `: ${assignment.error}` : ''}` };
    return { ok: true, agent: agentId, report: assignment.output ?? '' };
  };
  if (entry() && settled(entry()!.status)) return report();
  return new Promise<FlowHandOffResult>((resolve) => {
    let unsubscribe = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener('abort', stop);
    };
    const finish = () => {
      cleanup();
      resolve(report());
    };
    // Stop: cancel what the agent was handed (it would otherwise keep working after the person pressed Stop) and answer at once.
    function stop() {
      cleanup();
      workforce.cancelAgent(agentId, STOPPED_BY_PERSON);
      resolve({ ok: false, error: `${agentId} was stopped` });
    }
    unsubscribe = workforce.events.subscribe(() => { const current = entry(); if (current && settled(current.status)) finish(); });
    timer = setTimeout(finish, options.waitMs ?? WORKFORCE_HANDOFF_WAIT_MS);
    options.signal?.addEventListener('abort', stop);
  });
}
