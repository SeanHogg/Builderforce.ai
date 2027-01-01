/**
 * The session's assigned agents in a scheduled workforce run. The board runs them itself when the wake opens it
 * (`frontend/src/lib/workspace/scheduledPlay.ts`); a wake whose app declares agents never opens the board, so they run here:
 * on the Node side, while the run's app is still up, after the workforce succeeded. Every call goes to the API as the
 * schedule's owner, whose board role and each agent's saved access decide what may happen.
 */
import { CHAT_COMPLETIONS_PATH } from './modelRelay.mjs';

/** Kept back from the agents' work: finishing each run and having it checked takes calls too. */
export const WRAP_UP_MS = 60_000;
/** As long as a page's own report may be (`runResult.mjs`). */
const DETAIL_MAX = 300;

const reasonOf = (error) => String(error instanceof Error ? error.message : error).slice(0, 200);

/** The container's authenticated call as agent-workforce's `FetchJson`, every request ended by `deadline`. */
function fetchJsonUntil(platformFetch, deadline) {
  const over = AbortSignal.timeout(Math.max(0, deadline - Date.now()));
  return (path, { method, body, signal } = {}) =>
    platformFetch({ path, method, body }, signal ? AbortSignal.any([signal, over]) : over);
}

/**
 * `played`, with what the session's agents did folded in. Unchanged when the workforce did not succeed, when the wake is for
 * single objects only, or when the run has no board. Never rejects: agents that could not run fail the run, with the reason.
 */
export async function withSessionAgents(played, { sessionId, sessionDue, runId, platformFetch, deadline, loadHost, log }) {
  if (played.status !== 'succeeded' || sessionDue === false || !sessionId) return played;
  const before = played.detail ?? 'the workforce finished';
  let report;
  try {
    const host = await loadHost();
    const { ran, failures, skipped } = await host.runHeadlessSessionAgents({
      sessionId,
      runtimeId: `container:${runId}`.slice(0, 120),
      fetchJson: fetchJsonUntil(platformFetch, deadline),
      completionsPath: CHAT_COMPLETIONS_PATH,
      workMs: deadline - WRAP_UP_MS - Date.now(),
      onFault: (what, error) => log(`[session-runner] ${what}: ${reasonOf(error)}`),
    });
    report = host.foldDueWork({ status: played.status, detail: before }, { ran, total: ran + failures.length, failures, skipped, noun: 'agent', verb: 'ran' });
  } catch (error) {
    log(`[session-runner] session agents: ${reasonOf(error)}`);
    report = { status: 'failed', detail: `${before}; the session's agents could not run: ${reasonOf(error)}` };
  }
  return { ...report, detail: report.detail.slice(0, DETAIL_MAX) };
}
