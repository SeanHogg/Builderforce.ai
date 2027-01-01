/** A session's schedule came due: run every assigned agent that has something to do, through the same start as Run now. */
import { faultText } from '@/lib/apiClient';
import { sessionAgentRunsApi, type SessionAgent } from '@/lib/sessionAgentsApi';
import { startFailureOf, startSessionAgent } from './sessionAgentHost';
import { readSessionAgents } from './sessionAssignments';

/** Run one agent to its end. Null when it succeeded, else why not. */
async function runToEnd(sessionId: string, projectKey: string, { agentRef }: SessionAgent): Promise<string | null> {
  try {
    // The scheduled Play has the app up already, so there is nothing to open.
    const started = await startSessionAgent(sessionId, agentRef, { projectKey, siteId: null, open: () => undefined });
    if (!started) {
      const failure = startFailureOf(sessionId, agentRef);
      return failure?.reason || failure?.code || 'it is already being started';
    }
    await started.over;
    const run = await sessionAgentRunsApi.get(sessionId, started.runId);
    return run.status === 'succeeded' ? null : run.error ?? run.status;
  } catch (error) {
    // error-logging: the API client has reported the failed request; the scheduled run's report carries the reason.
    return faultText(error);
  }
}

export async function runScheduledAgents(sessionId: string, projectKey: string): Promise<{ ran: number; failures: string[] }> {
  const due = (await readSessionAgents(sessionId)).filter((agent) => agent.instructions.trim());
  const failures = (await Promise.all(due.map(async (agent) => {
    const reason = await runToEnd(sessionId, projectKey, agent);
    return reason === null ? [] : [`${agent.name ?? agent.agentRef}: ${reason}`];
  }))).flat();
  return { ran: due.length - failures.length, failures };
}
