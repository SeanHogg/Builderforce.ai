/** A session's schedule came due: run every assigned agent that has something to do, through the same start as Run now. */
import type { DueSessionAgentsOutcome } from '@builderforce/agent-workforce/session-run';
import { sessionAgentRunsApi } from '@/lib/sessionAgentsApi';
import { startFailureOf, startSessionAgent } from './sessionAgentHost';
import { readSessionAgents } from './sessionAssignments';

/** `card`: the app's card, which is what says a plain app (one with no application manifest) is up. */
export async function runScheduledAgents(sessionId: string, projectKey: string, card?: { siteId: string; title: string }): Promise<DueSessionAgentsOutcome> {
  const agents = await readSessionAgents(sessionId);
  // On demand: it comes with the agent kernel, which the board must not pay for until agents run.
  const { runDueSessionAgents } = await import('@builderforce/agent-workforce/session-run');
  return runDueSessionAgents(agents, {
    async start(agentRef) {
      // The scheduled Play has the app up already, so there is nothing to open.
      const started = await startSessionAgent(sessionId, agentRef, { projectKey, siteId: null, ...card, open: () => undefined });
      if (!started) throw startFailureOf(sessionId, agentRef)?.error ?? new Error('it is already being started');
      return started;
    },
    read: (runId) => sessionAgentRunsApi.get(sessionId, runId),
  });
}
