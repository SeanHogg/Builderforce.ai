import type { AgentFacts } from '@/lib/sessionAgents/agentSteps';
import { changedAfter, isOpenRun, latestRun } from '@/lib/sessionAgents/runSteps';
import { useSessionRun, useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { useRuntimeId, type SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useDiscardedResult, useHostedRunId, useRunStart, useUnsavedResult, type RunStart } from '@/lib/sessionAgents/tabRuns';
import type { SessionAgentRun, SessionAgentRunDetail } from '@/lib/sessionAgentsApi';

type DutyFacts = 'hasInstructions' | 'saved' | 'saving' | 'savedAt';

/**
 * An agent's newest run in a session, with what only this tab knows: a start in progress or one that failed, the app it runs in,
 * a run it hosts, a result not stored, and one that never will be (`lost`).
 */
export function useAgentRunState(sessionId: string, agentRef: string, app: SessionAppRuntime) {
  const { runs, failed } = useSessionRuns(sessionId);
  const started = useRunStart(sessionId, agentRef);
  const hostedRunId = useHostedRunId(sessionId, agentRef);
  const unsaved = useUnsavedResult(sessionId, agentRef);
  const runtimeId = useRuntimeId(app.projectKey, app.siteId);
  const listed = latestRun(runs ?? [], agentRef);
  const detail = useSessionRun(sessionId, listed?.id ?? null);
  // A run this tab has just opened is not in the list yet: it still reads as starting.
  const opening = hostedRunId !== null && (!listed || listed.id < hostedRunId);
  // A run opened since, here or in another browser, makes a failed start old news. Not known which runs are older: the failure stands.
  const startFailed = started.failure !== null && (started.failure.afterRun === undefined || (listed?.id ?? 0) <= started.failure.afterRun);
  const start: RunStart = started.failure && !startFailed ? { ...started, failure: null } : started;
  const discarded = useDiscardedResult(sessionId, agentRef);
  const newest = detail ?? listed;
  // The API may have ended the run itself, or a later one may have been opened: then no result is missing.
  const lost = discarded !== null && (newest === null || newest.id < discarded.runId || (newest.id === discarded.runId && isOpenRun(newest))) ? discarded : null;
  // Nobody works on it any more, whatever the API still says.
  const leftAlone = newest !== null && newest.status === 'running' && lost?.runId === newest.id;
  const run: SessionAgentRun | null = leftAlone ? { ...newest, status: 'unresponsive' } : newest;
  const shownDetail: SessionAgentRunDetail | null = detail && leftAlone ? { ...detail, status: 'unresponsive' } : detail;
  // "None waits" is believed only from a read that worked.
  const waiting = run?.waiting ?? null;
  const facts: Omit<AgentFacts, DutyFacts> = {
    run,
    starting: started.phase ?? (opening ? 'run' : null),
    startFailed,
    hosted: hostedRunId !== null && hostedRunId === listed?.id,
    unsaved: run && unsaved?.runId === run.id && isOpenRun(run) ? (unsaved.saving ? 'saving' : 'failed') : null,
    waiting: failed && waiting === 0 ? null : waiting,
    changedSinceCheck: Boolean(detail?.review && changedAfter(detail.steps, detail.review.at)),
    app: app.projectKey === null ? 'none' : runtimeId !== null ? 'running' : app.noPreview ? 'noPreview' : 'stopped',
  };
  return { facts, detail: shownDetail, lost, start, loading: runs === null && !failed, failed };
}
