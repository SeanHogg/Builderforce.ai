/**
 * RUN NOW for a session's assigned agent: the one way a run starts in this tab, whoever asks (the panel's button, the schedule).
 *
 * It lives outside React, so a run goes on when its panel closes. It finds or starts the app's runtime, asks the API for the
 * run, and hands the brief to `runAgentInRuntime`. What the run does is read back from the API (`sessionRuns.ts`), never here;
 * what the API cannot know yet is kept in `tabRuns.ts`.
 */
import { createCanvasToolHttpClient } from '@builderforce/agent-workforce';
import { ApiRequestError, apiRequestStream } from '@/lib/apiClient';
import { guardSharedRuntime } from '@/lib/browserRuntime/previewRuntime';
import { parseLlmError } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { CHAT_COMPLETIONS_PATH } from '@/lib/runTarget/webHostRelay';
import { sessionAgentRunsApi } from '@/lib/sessionAgentsApi';
import { platformFetchJson } from '@/lib/workforce/platformMemory';
import { forgetRun, markHosted, wasLeftBehind } from './hostedRunMark';
import { isOpenRun, latestRun } from './runSteps';
import { lastKnownRunId, refreshSessionRun, refreshSessionRuns } from './sessionRuns';
import { ensureRuntime, runningRuntime, RuntimeNotStarted, type SessionAppRuntime } from './sessionRuntime';
import { addHosted, discardResult, endStart, hostedRun, removeHosted, saveUnsaved, setStarting, startOf, tabNeedsRuntime, type StartFailure } from './tabRuns';

export { startFailureOf, useHostedRunId, useRunStart, type RunStart, type StartFailure } from './tabRuns';

// The runtime module knows nothing of agents: it is told when taking it would end one's work. Only this module starts any.
guardSharedRuntime(tabNeedsRuntime);

async function completeChat(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const answer = await apiRequestStream(CHAT_COMPLETIONS_PATH, {
    method: 'POST', body: JSON.stringify(body), expectedErrors: [400, 402, 403, 429, 500, 502, 503], ...(signal ? { signal } : {}),
  });
  if (!answer.ok) throw await parseLlmError(answer);
  return answer.json();
}

function failureOf(sessionId: string, agentRef: string, error: unknown): StartFailure {
  const afterRun = lastKnownRunId(sessionId, agentRef);
  return {
    code: error instanceof RuntimeNotStarted || error instanceof ApiRequestError ? error.code ?? null : null, error,
    ...(afterRun !== undefined && { afterRun }),
  };
}

/** End a run nobody works on any more, so a new one can start. A run another browser is working on is left alone. */
async function endLeftBehind(sessionId: string, agentRef: string): Promise<void> {
  const last = latestRun(await sessionAgentRunsApi.list(sessionId), agentRef);
  if (!last || !isOpenRun(last) || hostedRun(last.id)) return;
  if (last.status !== 'unresponsive' && !(await wasLeftBehind(last.id))) return;
  await sessionAgentRunsApi.cancel(sessionId, last.id);
  forgetRun(last.id);
}

async function begin(sessionId: string, agentRef: string, app: SessionAppRuntime): Promise<{ runId: number; over: Promise<void> }> {
  const waiting = setStarting(sessionId, agentRef, runningRuntime(app.projectKey, app.siteId, app.title) ? 'run' : 'app');
  const runtime = await ensureRuntime(app, undefined, waiting);
  setStarting(sessionId, agentRef, 'run');
  // Loaded before the run opens: a chunk that cannot load must not leave an open run behind.
  const { runAgentInRuntime } = await import('./runAgentInRuntime');
  await endLeftBehind(sessionId, agentRef);
  // All of that took time: the board may have closed, and the app stopped.
  if (waiting.aborted) throw new RuntimeNotStarted('cancelled');
  if (runtime.session.stopped?.()) throw new RuntimeNotStarted('app_failed');
  const { run, brief } = await sessionAgentRunsApi.start(sessionId, agentRef, { id: runtime.id });
  if (waiting.aborted) {
    // The API has opened it and nobody will work on it: it must not stay open.
    await sessionAgentRunsApi.cancel(sessionId, run.id).catch(recordedFailure('Ending a session agent run that was given up', undefined));
    refreshSessionRuns(sessionId);
    throw new RuntimeNotStarted('cancelled');
  }
  const release = markHosted(run.id);
  let save: (() => Promise<boolean>) | null = null;
  let stored = true;
  const work = runAgentInRuntime({
    brief, runtime, api: sessionAgentRunsApi, complete: completeChat,
    canvas: createCanvasToolHttpClient({ fetchJson: platformFetchJson, path: brief.canvasTool.path }),
    onStored: () => refreshSessionRun(sessionId, run.id),
    onUnsaved: (again) => { save = again; stored = false; },
    onDiscarded: (error) => { stored = false; discardResult(sessionId, agentRef, run.id, error); },
  });
  addHosted(sessionId, agentRef, run.id, work);
  refreshSessionRuns(sessionId);
  const over = work.over.finally(() => {
    // Not stored: the API still holds it as open, so the note stays and says it was left behind.
    release(!stored);
    removeHosted(sessionId, agentRef, run.id, save);
    refreshSessionRuns(sessionId);
  });
  return { runId: run.id, over };
}

/**
 * Start `agentRef` in the session's app, starting the app when it is not running. Resolves once the run is open, with its end;
 * null when it did not start, which `useRunStart` says why. A second call while one is starting does nothing.
 */
export async function startSessionAgent(sessionId: string, agentRef: string, app: SessionAppRuntime): Promise<{ runId: number; over: Promise<void> } | null> {
  if (startOf(sessionId, agentRef).phase) return null;
  try {
    const started = await begin(sessionId, agentRef, app);
    endStart(sessionId, agentRef);
    return started;
  } catch (error) {
    // error-logging: a wait somebody gave up is not a failure.
    if (error instanceof RuntimeNotStarted && error.code === 'cancelled') { endStart(sessionId, agentRef); return null; }
    recordedFailure('Starting a session agent', undefined)(error);
    endStart(sessionId, agentRef, failureOf(sessionId, agentRef, error));
    refreshSessionRuns(sessionId);
    return null;
  }
}

/** Try to store how the agent's run ended again, when that failed. */
export async function saveRunResult(sessionId: string, agentRef: string): Promise<void> {
  const runId = await saveUnsaved(sessionId, agentRef);
  if (runId !== null) {
    forgetRun(runId);
    refreshSessionRun(sessionId, runId);
  }
  refreshSessionRuns(sessionId);
}

/** When this tab hosts the run it hears the request now; another browser hears it with its next report. */
async function heard(sessionId: string, runId: number): Promise<void> {
  await hostedRun(runId)?.hear();
  refreshSessionRun(sessionId, runId);
  refreshSessionRuns(sessionId);
}

/** Send the running agent a message. Rejects with the API's reason. */
export async function steerSessionRun(sessionId: string, runId: number, message: string): Promise<void> {
  await sessionAgentRunsApi.steer(sessionId, runId, message);
  await heard(sessionId, runId);
}

/** Stop the run. Rejects with the API's reason. */
export async function stopSessionRun(sessionId: string, runId: number): Promise<void> {
  await sessionAgentRunsApi.cancel(sessionId, runId);
  forgetRun(runId);
  await heard(sessionId, runId);
}

/** Check the run against its "done when" list (again). Rejects with the API's reason. */
export async function reviewSessionRun(sessionId: string, runId: number): Promise<void> {
  try {
    await sessionAgentRunsApi.review(sessionId, runId);
  } finally {
    // Refused, because changes wait, say: what is shown is then out of date as well.
    refreshSessionRun(sessionId, runId);
    refreshSessionRuns(sessionId);
  }
}
