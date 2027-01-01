import type { AgentFacts } from '@/lib/sessionAgents/agentSteps';
import { changedAfter, isOpenRun, latestRun } from '@/lib/sessionAgents/runSteps';
import { changesWaiting, useSessionApprovals } from '@/lib/sessionAgents/sessionApprovals';
import { useSessionRun, useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { useRuntimeId, type SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useHostedRunId, useRunStart, useUnsavedResult, type RunStart } from '@/lib/sessionAgents/tabRuns';

type DutyFacts = 'hasInstructions' | 'saved' | 'saving' | 'savedAt';

/**
 * An agent's newest run in a session, with what only this tab knows: a start in progress or one that failed, the app it runs in,
 * a run it hosts, a result not stored. `canAnswer`: this person may answer what the run asks, so its waiting changes wait for them.
 */
export function useAgentRunState(sessionId: string, agentRef: string, app: SessionAppRuntime, canAnswer: boolean) {
  const { runs, failed } = useSessionRuns(sessionId);
  const started = useRunStart(sessionId, agentRef);
  const hostedRunId = useHostedRunId(sessionId, agentRef);
  const unsaved = useUnsavedResult(sessionId, agentRef);
  const approvals = useSessionApprovals(canAnswer ? sessionId : null);
  const runtimeId = useRuntimeId(app.projectKey, app.siteId);
  const listed = latestRun(runs ?? [], agentRef);
  const detail = useSessionRun(sessionId, listed?.id ?? null);
  // A run this tab has just opened is not in the list yet: it still reads as starting.
  const opening = hostedRunId !== null && (!listed || listed.id < hostedRunId);
  // A run opened since, here or in another browser, makes a failed start old news.
  const startFailed = started.failure !== null && (listed?.id ?? 0) <= (started.failure.afterRun ?? 0);
  const start: RunStart = started.failure && !startFailed ? { ...started, failure: null } : started;
  const run = detail ?? listed;
  const facts: Omit<AgentFacts, DutyFacts> = {
    run,
    starting: started.phase ?? (opening ? 'run' : null),
    startFailed,
    hosted: hostedRunId !== null && hostedRunId === listed?.id,
    unsaved: run && unsaved?.runId === run.id && isOpenRun(run) ? (unsaved.saving ? 'saving' : 'failed') : null,
    waiting: listed ? changesWaiting(approvals, listed.id) : 0,
    changedSinceCheck: Boolean(detail?.review && changedAfter(detail.steps, detail.review.at)),
    app: app.projectKey === null ? 'none' : runtimeId !== null ? 'running' : app.noPreview ? 'noPreview' : 'stopped',
  };
  return { facts, detail, start, loading: runs === null && !failed, failed };
}
