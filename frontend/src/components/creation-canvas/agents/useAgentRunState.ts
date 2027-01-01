import type { AgentFacts } from '@/lib/sessionAgents/agentSteps';
import { latestRun } from '@/lib/sessionAgents/runSteps';
import { useHostedRunId, useRunStart } from '@/lib/sessionAgents/sessionAgentHost';
import { useSessionRun, useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { useRuntimeId, type SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';

/** An agent's newest run in a session, with what only this tab knows: a start in progress, the app it runs in, a run it hosts. */
export function useAgentRunState(sessionId: string, agentRef: string, app: SessionAppRuntime) {
  const { runs, failed } = useSessionRuns(sessionId);
  const start = useRunStart(sessionId, agentRef);
  const hostedRunId = useHostedRunId(sessionId, agentRef);
  const runtimeId = useRuntimeId(app.projectKey);
  const listed = latestRun(runs ?? [], agentRef);
  const detail = useSessionRun(sessionId, listed?.id ?? null);
  // A run this tab has just opened is not in the list yet: it still reads as starting.
  const opening = hostedRunId !== null && (!listed || listed.id < hostedRunId);
  const facts: Pick<AgentFacts, 'run' | 'starting' | 'hosted' | 'app'> = {
    run: detail ?? listed,
    starting: start.phase ?? (opening ? 'run' : null),
    hosted: hostedRunId !== null && hostedRunId === listed?.id,
    app: app.projectKey === null ? 'none' : runtimeId === null ? 'stopped' : 'running',
  };
  return { facts, detail, start, loading: runs === null && !failed, failed };
}
