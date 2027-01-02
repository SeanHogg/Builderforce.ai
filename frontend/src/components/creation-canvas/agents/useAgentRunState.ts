import type { AgentFacts } from '@/lib/sessionAgents/agentSteps';
import { changedAfter, isOpenRun, latestRun } from '@/lib/sessionAgents/runSteps';
import { useSessionRun, useSessionRuns } from '@/lib/sessionAgents/sessionRuns';
import { useRuntimeId, type SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useDiscardedResult, useHostedRunId, useRunStart, useUnsavedResult, type DiscardedResult, type RunStart, type UnsavedResult } from '@/lib/sessionAgents/tabRuns';
import type { SessionAgentRun, SessionAgentRunDetail } from '@/lib/sessionAgentsApi';

type DutyFacts = 'hasInstructions' | 'saved' | 'saving' | 'savedAt';

/** A run opened since, here or in another browser, makes a failed start old news. Not known which runs are older: the failure stands. */
function failureStands({ failure }: RunStart, listed: SessionAgentRun | null): boolean {
  return failure !== null && (failure.afterRun === undefined || (listed?.id ?? 0) <= failure.afterRun);
}

/** The result that is missing. The API may have ended the run itself, or a later one may have been opened: then none is. */
function missingResult(discarded: DiscardedResult | null, newest: SessionAgentRun | null): DiscardedResult | null {
  if (discarded === null || newest === null || newest.id < discarded.runId) return discarded;
  return newest.id === discarded.runId && isOpenRun(newest) ? discarded : null;
}

/** How the run ended is known to this tab only: whether it is being stored again. */
function unsavedOf(run: SessionAgentRun | null, unsaved: UnsavedResult | null): AgentFacts['unsaved'] {
  if (!run || unsaved?.runId !== run.id || !isOpenRun(run)) return null;
  return unsaved.saving ? 'saving' : 'failed';
}

function appFact({ projectKey, noPreview }: SessionAppRuntime, runtimeId: string | null): AgentFacts['app'] {
  if (projectKey === null) return 'none';
  if (runtimeId !== null) return 'running';
  return noPreview ? 'noPreview' : 'stopped';
}

const changedSinceCheck = (detail: SessionAgentRunDetail | null): boolean =>
  Boolean(detail?.review && changedAfter(detail.steps, detail.review.at));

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
  const startFailed = failureStands(started, listed);
  const start: RunStart = started.failure && !startFailed ? { ...started, failure: null } : started;
  const newest = detail ?? listed;
  const lost = missingResult(useDiscardedResult(sessionId, agentRef), newest);
  // Nobody works on it any more, whatever the API still says.
  const leftAlone = newest?.status === 'running' && lost?.runId === newest.id;
  const asItStands = <R extends SessionAgentRun>(run: R | null): R | null => (run && leftAlone ? { ...run, status: 'unresponsive' } : run);
  const run = asItStands<SessionAgentRun>(newest);
  // "None waits" is believed only from a read that worked.
  const waiting = run?.waiting ?? null;
  const facts: Omit<AgentFacts, DutyFacts> = {
    run,
    starting: started.phase ?? (opening ? 'run' : null),
    startFailed,
    hosted: hostedRunId !== null && hostedRunId === listed?.id,
    unsaved: unsavedOf(run, unsaved),
    waiting: failed && waiting === 0 ? null : waiting,
    changedSinceCheck: changedSinceCheck(detail),
    app: appFact(app, runtimeId),
  };
  return { facts, detail: asItStands(detail), lost, start, loading: runs === null && !failed, failed };
}
