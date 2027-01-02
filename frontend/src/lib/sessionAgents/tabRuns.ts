/**
 * What only THIS TAB knows about a session's agent runs: a start in progress or one that failed, the runs it hosts, and a
 * result the API would not store. It outlives the panel, which the app's surface replaces while the app starts. The board's
 * frame reads it too, so it brings no runtime, kernel or API client with it.
 */
import { useSyncExternalStore } from 'react';
import type { HostedRun } from './runAgentInRuntime';

export interface StartFailure {
  /** The API's refusal code, or this tab's (`RuntimeRefusal`). Null: no code, only what was thrown. */
  code: string | null;
  /** What was thrown: whoever shows it words it in the reader's language. */
  error: unknown;
  /** The agent's newest run when it failed, 0 for none: a later one makes this old news. Undefined: its runs were not read yet. */
  afterRun?: number;
}

export interface RunStart {
  /** `app`: waiting for the app to come up. `run`: the API is opening the run. Null: nothing is being started. */
  phase: 'app' | 'run' | null;
  failure: StartFailure | null;
}

/** How a run ended, which the API has not stored. */
export interface UnsavedResult {
  runId: number;
  /** It is being tried again now. */
  saving: boolean;
}

/** How a run ended, which the API will never store: the run is gone, or this person may not write it. */
export interface DiscardedResult {
  runId: number;
  /** What the API answered: whoever shows it words it in the reader's language. */
  error: unknown;
}

interface HeldResult extends UnsavedResult {
  /** Tries again to store it. */
  save: () => Promise<boolean>;
}

const IDLE: RunStart = { phase: null, failure: null };
const starts = new Map<string, RunStart>();
const waits = new Map<string, AbortController>();
const hosted = new Map<number, HostedRun>();
const hostedByAgent = new Map<string, number>();
const unsaved = new Map<string, HeldResult>();
const discarded = new Map<string, DiscardedResult>();
const listeners = new Set<() => void>();

const keyOf = (sessionId: string, agentRef: string) => `${sessionId}|${agentRef}`;
const isStarting = ({ phase }: RunStart) => phase !== null;
/** Closing the tab would end a run or a start, or lose a result. */
const hostsRuns = () => hosted.size > 0 || unsaved.size > 0 || [...starts.values()].some(isStarting);
const warnBeforeClosing = (event: BeforeUnloadEvent) => event.preventDefault();

function changed(): void {
  if (typeof window !== 'undefined') {
    // Adding the same listener again changes nothing.
    if (hostsRuns()) window.addEventListener('beforeunload', warnBeforeClosing);
    else window.removeEventListener('beforeunload', warnBeforeClosing);
  }
  for (const listener of [...listeners]) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// ── Starting ────────────────────────────────────────────────────────────────

export const startOf = (sessionId: string, agentRef: string): RunStart => starts.get(keyOf(sessionId, agentRef)) ?? IDLE;

/** Why the last start failed, for a caller outside React. */
export const startFailureOf = (sessionId: string, agentRef: string): StartFailure | null => startOf(sessionId, agentRef).failure;

/** The start in progress, or the one that failed. */
export function useRunStart(sessionId: string, agentRef: string): RunStart {
  return useSyncExternalStore(subscribe, () => startOf(sessionId, agentRef), () => IDLE);
}

/** Says where a start is; answers the signal that gives its wait for the app up. */
export function setStarting(sessionId: string, agentRef: string, phase: 'app' | 'run'): AbortSignal {
  const key = keyOf(sessionId, agentRef);
  const wait = waits.get(key) ?? new AbortController();
  waits.set(key, wait);
  starts.set(key, { phase, failure: null });
  changed();
  return wait.signal;
}

/** The start is over: it failed, or there is nothing to say about it. */
export function endStart(sessionId: string, agentRef: string, failure: StartFailure | null = null): void {
  const key = keyOf(sessionId, agentRef);
  waits.delete(key);
  if (failure) starts.set(key, { phase: null, failure });
  else starts.delete(key);
  changed();
}

/** Stop waiting for the app. A run the API is opening already goes on: it is stopped as a run. */
export function cancelStart(sessionId: string, agentRef: string): void {
  waits.get(keyOf(sessionId, agentRef))?.abort();
}

/** The board closed, and its app with it: nothing of it is waited for any more. */
export function cancelStartsOf(sessionId: string): void {
  for (const [key, wait] of [...waits]) if (key.startsWith(keyOf(sessionId, ''))) wait.abort();
}

/** What failed to start was changed since: the failure says nothing about what is saved now. */
export function forgetStartFailure(sessionId: string, agentRef: string): void {
  if (startFailureOf(sessionId, agentRef)) endStart(sessionId, agentRef);
}

/** The session's runs are known now: a failure noted before that is older than any run opened from here on. */
export function settleFailures(sessionId: string, newestRun: (agentRef: string) => number): void {
  const prefix = keyOf(sessionId, '');
  let settled = false;
  for (const [key, { phase, failure }] of [...starts]) {
    if (!key.startsWith(prefix) || !failure || failure.afterRun !== undefined) continue;
    starts.set(key, { phase, failure: { ...failure, afterRun: newestRun(key.slice(prefix.length)) } });
    settled = true;
  }
  if (settled) changed();
}

// ── Hosting ─────────────────────────────────────────────────────────────────

export const hostedRun = (runId: number): HostedRun | undefined => hosted.get(runId);

export function addHosted(sessionId: string, agentRef: string, runId: number, run: HostedRun): void {
  const key = keyOf(sessionId, agentRef);
  hosted.set(runId, run);
  hostedByAgent.set(key, runId);
  unsaved.delete(key);
  discarded.delete(key);
  changed();
}

/** The run is over here. `save`: its result is not stored, and this tries again. */
export function removeHosted(sessionId: string, agentRef: string, runId: number, save: (() => Promise<boolean>) | null): void {
  const key = keyOf(sessionId, agentRef);
  hosted.delete(runId);
  if (hostedByAgent.get(key) === runId) hostedByAgent.delete(key);
  if (save) unsaved.set(key, { runId, saving: false, save });
  changed();
}

/** The agent's run this tab is at: working, or finishing and checking it. It may be newer than the last read of the runs. */
export function useHostedRunId(sessionId: string, agentRef: string): number | null {
  return useSyncExternalStore(subscribe, () => hostedByAgent.get(keyOf(sessionId, agentRef)) ?? null, () => null);
}

/** Closing this session's board would end a run or a start, or lose a result. */
export function useHostsRuns(sessionId: string): boolean {
  const ofSession = (key: string) => key.startsWith(keyOf(sessionId, ''));
  return useSyncExternalStore(
    subscribe,
    () => [...hostedByAgent.keys(), ...unsaved.keys()].some(ofSession) || [...starts].some(([key, start]) => ofSession(key) && isStarting(start)),
    () => false,
  );
}

/**
 * Taking the page's runtime away would end an agent's work. A run that only finishes or is checked needs no runtime, and a start
 * that waits for its app is the one asking for it.
 */
export const tabNeedsRuntime = (): boolean =>
  [...hosted.values()].some((run) => run.working()) || [...starts.values()].some(({ phase }) => phase === 'run');

/** The agent's result that is not stored. */
export function useUnsavedResult(sessionId: string, agentRef: string): UnsavedResult | null {
  return useSyncExternalStore(subscribe, () => unsaved.get(keyOf(sessionId, agentRef)) ?? null, () => null);
}

/** The API holds the run as over (stopped, or ended by its own rules): there is no result left to store. */
export function forgetUnsaved(runId: number): void {
  for (const [key, held] of unsaved) {
    if (held.runId !== runId) continue;
    unsaved.delete(key);
    changed();
    return;
  }
}

/** The run's result is lost for good: it is not offered again, and `error` is kept to say why. The agent's next run clears it. */
export function discardResult(sessionId: string, agentRef: string, runId: number, error: unknown): void {
  const key = keyOf(sessionId, agentRef);
  if (unsaved.get(key)?.runId === runId) unsaved.delete(key);
  discarded.set(key, { runId, error });
  changed();
}

/** The agent's last result, when it was lost. */
export function useDiscardedResult(sessionId: string, agentRef: string): DiscardedResult | null {
  return useSyncExternalStore(subscribe, () => discarded.get(keyOf(sessionId, agentRef)) ?? null, () => null);
}

/** Try to store the result again. Answers the run it belongs to once it is stored, else null: it can be tried again, or was discarded. */
export async function saveUnsaved(sessionId: string, agentRef: string): Promise<number | null> {
  const key = keyOf(sessionId, agentRef);
  const held = unsaved.get(key);
  if (!held || held.saving) return null;
  const saving = { ...held, saving: true };
  unsaved.set(key, saving);
  changed();
  let settled = false;
  try {
    settled = await held.save();
  } finally {
    // A new run may have taken its place meanwhile. A try that threw can be made again too.
    if (unsaved.get(key) === saving) {
      if (settled) unsaved.delete(key);
      else unsaved.set(key, held);
    }
    changed();
  }
  return settled && discarded.get(key)?.runId !== held.runId ? held.runId : null;
}
