/**
 * RUN NOW for a session's assigned agent: the one way a run starts in this tab, whoever asks (the panel's button, the schedule).
 *
 * It lives outside React, so a run goes on when its panel closes. It finds or starts the app's runtime, asks the API for the
 * run, and hands the brief to `runAgentInRuntime`. What the run does is read back from the API (`sessionRuns.ts`), never here:
 * this store holds only what the API cannot know yet, which is a start in progress and a start that failed.
 */
import { createCanvasToolHttpClient } from '@builderforce/agent-workforce';
import { useSyncExternalStore } from 'react';
import { ApiRequestError, apiRequestStream, faultText } from '@/lib/apiClient';
import { parseLlmError } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { CHAT_COMPLETIONS_PATH } from '@/lib/runTarget/webHostRelay';
import { sessionAgentRunsApi } from '@/lib/sessionAgentsApi';
import { platformFetchJson } from '@/lib/workforce/platformMemory';
import { forgetRun, markHosted, wasLeftBehind } from './hostedRunMark';
import type { HostedRun } from './runAgentInRuntime';
import { isOpenRun, latestRun } from './runSteps';
import { refreshSessionRun, refreshSessionRuns } from './sessionRuns';
import { ensureRuntime, runningRuntime, RuntimeNotStarted, type SessionAppRuntime } from './sessionRuntime';

export interface StartFailure {
  /** The API's refusal code, or this tab's (`app_failed`, `timed_out`). Null: no code, only a reason. */
  code: string | null;
  reason: string;
}

export interface RunStart {
  /** `app`: waiting for the app to come up. `run`: the API is opening the run. Null: nothing is being started. */
  phase: 'app' | 'run' | null;
  failure: StartFailure | null;
}

const IDLE: RunStart = { phase: null, failure: null };
const starts = new Map<string, RunStart>();
const hosted = new Map<number, HostedRun>();
const hostedByAgent = new Map<string, number>();
const listeners = new Set<() => void>();

const keyOf = (sessionId: string, agentRef: string) => `${sessionId}|${agentRef}`;

const notify = () => { for (const listener of listeners) listener(); };

function setStart(key: string, next: RunStart): void {
  starts.set(key, next);
  notify();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The start in progress, or the one that failed. */
export function useRunStart(sessionId: string, agentRef: string): RunStart {
  return useSyncExternalStore(subscribe, () => starts.get(keyOf(sessionId, agentRef)) ?? IDLE, () => IDLE);
}

/** The agent's run this tab is at: working, or finishing and checking it. It may be newer than the last read of the runs. */
export function useHostedRunId(sessionId: string, agentRef: string): number | null {
  return useSyncExternalStore(subscribe, () => hostedByAgent.get(keyOf(sessionId, agentRef)) ?? null, () => null);
}

async function completeChat(body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const answer = await apiRequestStream(CHAT_COMPLETIONS_PATH, {
    method: 'POST', body: JSON.stringify(body), expectedErrors: [400, 402, 403, 429, 500, 502, 503], ...(signal ? { signal } : {}),
  });
  if (!answer.ok) throw await parseLlmError(answer);
  return answer.json();
}

function failureOf(error: unknown): StartFailure {
  if (error instanceof RuntimeNotStarted) return { code: error.code, reason: error.message };
  return { code: error instanceof ApiRequestError ? error.code ?? null : null, reason: faultText(error) };
}

/** End a run nobody works on any more, so a new one can start. A run another browser is working on is left alone. */
async function endLeftBehind(sessionId: string, agentRef: string): Promise<void> {
  const last = latestRun(await sessionAgentRunsApi.list(sessionId), agentRef);
  if (!last || !isOpenRun(last) || hosted.has(last.id)) return;
  if (last.status !== 'unresponsive' && !(await wasLeftBehind(last.id))) return;
  await sessionAgentRunsApi.cancel(sessionId, last.id);
  forgetRun(last.id);
}

async function begin(sessionId: string, agentRef: string, app: SessionAppRuntime, key: string): Promise<{ runId: number; over: Promise<void> }> {
  setStart(key, { phase: runningRuntime(app.projectKey) ? 'run' : 'app', failure: null });
  const runtime = await ensureRuntime(app);
  setStart(key, { phase: 'run', failure: null });
  // Loaded before the run opens: a chunk that cannot load must not leave an open run behind.
  const { runAgentInRuntime } = await import('./runAgentInRuntime');
  await endLeftBehind(sessionId, agentRef);
  const { run, brief } = await sessionAgentRunsApi.start(sessionId, agentRef, { id: runtime.id });
  const release = markHosted(run.id);
  const work = runAgentInRuntime({
    brief, runtime, api: sessionAgentRunsApi, complete: completeChat,
    canvas: createCanvasToolHttpClient({ fetchJson: platformFetchJson, path: brief.canvasTool.path }),
    onStored: () => refreshSessionRun(sessionId, run.id),
  });
  hosted.set(run.id, work);
  hostedByAgent.set(key, run.id);
  refreshSessionRuns(sessionId);
  const over = work.over.finally(() => {
    hosted.delete(run.id);
    if (hostedByAgent.get(key) === run.id) hostedByAgent.delete(key);
    release();
    notify();
    refreshSessionRuns(sessionId);
  });
  return { runId: run.id, over };
}

/**
 * Start `agentRef` in the session's app, starting the app when it is not running. Resolves once the run is open, with its end;
 * null when it did not start, which {@link useRunStart} says why. A second call while one is starting does nothing.
 */
export async function startSessionAgent(sessionId: string, agentRef: string, app: SessionAppRuntime): Promise<{ runId: number; over: Promise<void> } | null> {
  const key = keyOf(sessionId, agentRef);
  if (starts.get(key)?.phase) return null;
  try {
    const started = await begin(sessionId, agentRef, app, key);
    setStart(key, IDLE);
    return started;
  } catch (error) {
    recordedFailure('Starting a session agent', undefined)(error);
    setStart(key, { phase: null, failure: failureOf(error) });
    refreshSessionRuns(sessionId);
    return null;
  }
}

/** Why the last start failed, for a caller outside React. */
export const startFailureOf = (sessionId: string, agentRef: string): StartFailure | null => starts.get(keyOf(sessionId, agentRef))?.failure ?? null;

/** When this tab hosts the run it hears the request now; another browser hears it with its next report. */
async function heard(sessionId: string, runId: number): Promise<void> {
  await hosted.get(runId)?.hear();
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
  await sessionAgentRunsApi.review(sessionId, runId);
  refreshSessionRun(sessionId, runId);
  refreshSessionRuns(sessionId);
}
