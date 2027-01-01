import { faultText } from '@/lib/apiClient';
import { isOpenRun, latestRun } from '@/lib/sessionAgents/runSteps';
import { steerSessionRun, stopSessionRun } from '@/lib/sessionAgents/sessionAgentHost';
import { sessionAgentRunsApi } from '@/lib/sessionAgentsApi';
import { manifestAgentRef } from './manifestAgents';

/**
 * STEER AND CANCEL a manifest agent's run from the room: the session run's own control route, the one the Agents panel uses.
 * The answer is what really happened; an agent with no run open says so, and is never told to have been steered.
 *
 * One entry per control, so the panel renders one button per entry and branches on none.
 */
export const AGENT_RUN_CONTROLS = {
  steer: (sessionId: string, runId: number, message: string) => steerSessionRun(sessionId, runId, message),
  cancel: (sessionId: string, runId: number) => stopSessionRun(sessionId, runId),
} as const;

export type AgentRunControl = keyof typeof AGENT_RUN_CONTROLS;

export interface AgentRunControlArgs {
  /** The session the agent works in; null for a draft on this device, where nothing runs. */
  sessionId: string | null;
  /** The agent's id in the app's manifest. */
  agentId: string;
  /** The direction (steer only). */
  message: string;
}

/** `no_run`: the agent has no run open. `refused`: the API said no, or could not be reached; `reason` says which. */
export type AgentRunControlOutcome = { ok: true } | { ok: false; code: 'no_run' } | { ok: false; code: 'refused'; reason: string };

/** Run one control. Never rejects. */
export async function runAgentControl(control: AgentRunControl, { sessionId, agentId, message }: AgentRunControlArgs): Promise<AgentRunControlOutcome> {
  if (sessionId === null) return { ok: false, code: 'no_run' };
  try {
    const run = latestRun(await sessionAgentRunsApi.list(sessionId), manifestAgentRef(agentId));
    if (!run || !isOpenRun(run)) return { ok: false, code: 'no_run' };
    await AGENT_RUN_CONTROLS[control](sessionId, run.id, message.trim());
    return { ok: true };
  } catch (error) {
    // error-logging: the API client has reported the failed request; the panel shows its reason.
    return { ok: false, code: 'refused', reason: faultText(error) };
  }
}
