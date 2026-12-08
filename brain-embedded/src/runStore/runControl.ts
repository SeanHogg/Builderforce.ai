/**
 * The run store's OBSERVE-AND-CONTROL surface — everything a mounted view, a run driver
 * or a tool that waits calls on a chat's run cell: subscribe and read the snapshot,
 * Stop, clear the error, answer a confirmation, mirror a run executing elsewhere.
 * Starting a run is `startRun.ts`; the run itself is the agent's (`../run/runPrepared.ts`).
 */

import { stepRow } from '@builderforce/agent-loop';
import type { BrainMessage } from '../types';
import type { BrainTraceEvent } from '../brainTriage';
import { getRunDriver } from '../runDriver';
import { forgetResolvedModels } from '../lastResolvedModel';
import { forgetPendingWords } from '../pendingWords';
import { drainRunSteering } from '../runSteering';
import { toolActivity } from '../runActivity';
import { EMPTY_SNAPSHOT } from './runCell';
import { cells, emit, getCell, nowIso, pushTrace, recordAppended, runStoreResetHooks, storeListeners } from './runCells';
import { STOPPED_TURN_STEP, stoppedBeforeStartRow } from '../stoppedTurn';
import { stoppedTurnOf } from './turnPersistence';

/**
 * The run driver owns CHAT runs only (numeric keys): a run hosted through
 * `startEngineRun` (a string key) always executes in this process.
 */
function driverFor(key: RunKey) {
  return typeof key === 'number' ? getRunDriver() : null;
}
import type { BrainRunPersistence, RunKey } from './runTypes';
import type { BrainRunSnapshot, GlobalRunState } from './runSnapshotTypes';
import type { PendingTurn } from '../usePendingTurns';

/**
 * Drop all run state. For tests/teardown only — there's no per-chat eviction in
 * normal operation (transcripts are session-lived grounding, as before).
 */
export function resetBrainRunStore(): void {
  cells.clear();
  runStoreResetHooks();
  forgetResolvedModels();
}

/** Number of run cells currently retained in memory (diagnostics/tests). */
export function getRunStoreSize(): number {
  return cells.size;
}

/**
 * Subscribe to ANY run-state change across all chats (a run starting, finishing,
 * or pausing on a confirm — in any chat, mounted or not). Returns an unsubscribe
 * fn. Pair with {@link getGlobalRunState} to render a cross-chat live indicator.
 */
export function subscribeRunStore(listener: () => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

/**
 * Which chats are live right now, split into actively-executing (`running`) and
 * paused-on-a-confirm (`awaiting`). Disjoint: a chat paused on a confirm is in
 * `awaiting` only. Recomputed from the current cells on each call — cheap (a scan
 * of the bounded cell map); callers debounce via a stable key of the two lists.
 */
export function getGlobalRunState(): GlobalRunState {
  const running: number[] = [];
  const awaiting: number[] = [];
  for (const [id, cell] of cells) {
    // Chats only: an engine-hosted run (a canvas turn) is observed by its own key.
    if (typeof id !== 'number') continue;
    if (cell.pendingConfirm) awaiting.push(id);
    else if (cell.running) running.push(id);
    // A terminal ask_user that ended the run but nobody has answered: the run is
    // over (neither running nor confirm-gated), yet the chat is still BLOCKED on a
    // human — surface it as awaiting so the history row draws the question marker.
    else if (cell.pendingQuestion) awaiting.push(id);
  }
  return { running, awaiting };
}

/** Subscribe to a chat's run state. Returns an unsubscribe fn. */
export function subscribeRun(chatId: RunKey, listener: () => void): () => void {
  const c = getCell(chatId);
  c.listeners.add(listener);
  return () => {
    c.listeners.delete(listener);
  };
}

/**
 * The cancel signal of a chat's IN-FLIGHT run, or undefined when nothing is running.
 *
 * Exists for the same reason {@link requestRunConfirm} is callable from outside the
 * cell: work the run starts that is not the loop itself — a delegated sub-agent running
 * its own nested loop inside one tool call — must stop when the user presses Stop, and
 * the controller is created by {@link startRun}, after the host has already assembled the
 * catalog that carries that tool. So the tool reads it at CALL time, by chat.
 */
export function runAbortSignal(chatId: RunKey): AbortSignal | undefined {
  return cells.get(chatId)?.abort?.signal;
}

/**
 * Splice a message persisted OUTSIDE the loop into a chat's live view — a delegated
 * child's report, posted while its parent run is still going. Persisting alone put it in
 * the chat store, but the panel showed it only after a reload: mounted views merge the
 * run's `appended` buffer, and nothing had told the buffer.
 */
export function appendRunMessage(chatId: RunKey, msg: BrainMessage): void {
  const c = cells.get(chatId);
  if (!c) return;
  recordAppended(c, msg);
  emit(c);
}

/** Current snapshot (referentially stable until something changes). */
export function getRunSnapshot(chatId: RunKey | null): BrainRunSnapshot {
  if (chatId == null) return EMPTY_SNAPSHOT;
  return (cells.get(chatId)?.snapshot) ?? EMPTY_SNAPSHOT;
}

export function isRunning(chatId: RunKey | null): boolean {
  return chatId != null && (cells.get(chatId)?.running ?? false);
}

/** Running, or about to be (a continuation holds the claim): the chat is not free to launch another run. */
export function isLive(chatId: RunKey | null): boolean {
  const c = chatId == null ? undefined : cells.get(chatId);
  return !!c && (c.running || c.claim !== null);
}

/** The accumulated execution trace for a chat (for the capture/triage report). */
export function getRunTrace(chatId: RunKey | null): BrainTraceEvent[] {
  if (chatId == null) return [];
  return cells.get(chatId)?.trace ?? [];
}

/** The workflow stage spans measured for a chat's runs (read with the trace by the triage report). */
export function getRunWorkflow(chatId: RunKey | null): BrainTraceEvent[] {
  if (chatId == null) return [];
  return cells.get(chatId)?.workflow ?? [];
}

/**
 * Stop a chat's in-flight run. Aborts the streaming LLM request (which rejects
 * the in-flight `stream()` — the loop treats an aborted signal as a clean exit,
 * surfacing no error) and resolves any paused human-in-the-loop confirmation as
 * declined so a loop waiting on the gate can also unwind. Records a `stopped`
 * trace step for triage. No-op if nothing is running for this chat.
 *
 * What the model was streaming, and which model it was, are captured FIRST — a Stop
 * is pressed exactly when a model has gone wrong, and clearing the bubble used to
 * destroy the only evidence of what it did. The unwinding run persists both
 * ({@link keepStoppedTurn}); see `stoppedTurn.ts`.
 *
 * `running` flips to false when the run unwinds and `startRun`'s `finally`
 * fires; we emit here too so the Stop is reflected immediately.
 */
/**
 * A run the Stop reached while it was still setting up, before its loop started — the ONE
 * place both the conversation (`launch`) and the editor's host (`runTurn`) settle it:
 *  - the same {@link STOPPED_TURN_STEP} a mid-run Stop records, so the run journal reads it
 *    as cancelled (not completed) and the diagnostics count it as a stop;
 *  - an answer row after the person's saved turn (`stoppedBeforeStartRow`), or a reopened
 *    chat (the auto-reply on load, Retry) would start that work after all.
 * Best-effort: the run did not start either way. Resolves to the saved row, if any.
 */
export async function stopBeforeStart(runKey: RunKey, chatId: number, persistence: Pick<BrainRunPersistence, 'sendMessages'>, still: () => boolean = () => true, runId?: string): Promise<BrainMessage | undefined> {
  const c = getCell(runKey);
  const step: BrainTraceEvent = { ts: nowIso(), category: 'message', label: STOPPED_TURN_STEP, result: 'Stopped by user before the run started.' };
  pushTrace(c, step);
  try {
    // The step is durable too (no run is persisting steps yet), so a reopened chat's
    // diagnostics count the stop; the answer row comes last, after the person's turn.
    const rows = await persistence.sendMessages(chatId, [stepRow(step, runId), stoppedBeforeStartRow()]);
    const row = rows[rows.length - 1];
    // Mirrored like every row a run persists, so a host-run panel sees it on `run.sync`.
    // Late (the caller stopped waiting): the row is saved, but the cell may already be a newer turn's.
    if (row && still()) {
      recordAppended(c, row);
      emit(c);
    }
    return row;
  } catch {
    return undefined;
  }
}

/**
 * The Stop ends the conversation's work, waiting words included: what was steered and not yet read is dropped with
 * the run - from the inbox, and from the device's journal (a dropped word must not come back on the next open and
 * start what the person stopped). Here, in the store, so EVERY entry point to Stop clears it: the composer's button,
 * a typed stop, the conversation's own `stop`.
 */
function dropWaitingWords(chatId: RunKey): void {
  if (typeof chatId !== 'number') return;
  for (const dropped of drainRunSteering(chatId)) forgetPendingWords(chatId, [dropped.eventKey]);
  for (const hook of stopHooks) hook(chatId);
}

/** What else a Stop on a chat ends: modules that hold words for a chat's run (`chatDelivery`) register to drop them. */
const stopHooks = new Set<(chatId: number) => void>();
export function onRunStopped(hook: (chatId: number) => void): void {
  stopHooks.add(hook);
}

/**
 * A host that SEQUENCES several runs on one key (the canvas: each specialist, then the Brain) has stretches where no run is live -
 * a Stop pressed there reaches no run's abort. This is the same Stop seen from those stretches: the signal aborts on the next
 * `stopRun(runKey)`, so the sequencer ends and no further turn starts. Dispose when the sequence ends.
 */
const stopWatchers = new Map<RunKey, Set<AbortController>>();
export function watchRunStop(runKey: RunKey): { signal: AbortSignal; dispose: () => void } {
  const controller = new AbortController();
  let set = stopWatchers.get(runKey);
  if (!set) { set = new Set(); stopWatchers.set(runKey, set); }
  set.add(controller);
  return {
    signal: controller.signal,
    dispose: () => {
      const watching = stopWatchers.get(runKey);
      watching?.delete(controller);
      if (watching && watching.size === 0) stopWatchers.delete(runKey);
    },
  };
}

export function stopRun(chatId: RunKey): void {
  for (const watcher of stopWatchers.get(chatId) ?? []) watcher.abort();
  dropWaitingWords(chatId);
  const driver = driverFor(chatId);
  if (driver) return driver.stop(chatId as number);
  const c = cells.get(chatId);
  if (c) {
    c.stopEpoch += 1;
    // A claim is released ONLY by its holder (and every await the holder makes is bounded): a Stop
    // does not take the chat from it. The holder sees the epoch at its next boundary and exits.
    if (c.claim) emit(c);
  }
  // Already stopped and unwinding: a second press must not record a second Stop.
  if (!c || !c.running || c.abort?.signal.aborted) return;
  const stopped = stoppedTurnOf(c);
  c.stoppedTurn = stopped;
  c.abort?.abort();
  if (c.confirmResolver) {
    const resolve = c.confirmResolver;
    c.confirmResolver = null;
    c.pendingConfirm = null;
    resolve(false);
  }
  c.streamingText = '';
  // Nothing is in flight any more. Cleared here as well as in startRun's finally
  // so the indicator disappears the instant Stop is pressed, rather than when the
  // aborted loop finally unwinds.
  c.activity = null;
  c.turn = null;
  // pushTrace emits, so subscribers see both the trace step and the cleared
  // streaming buffer in one go.
  pushTrace(c, stopped.event);
}

/**
 * Clear a chat's surfaced run error so the UI's error banner can be dismissed.
 * The error lives on the run cell (set when the LLM stream / tool loop threw),
 * so the hook's local `setError('')` can't reach it — this is the store-side
 * companion `clearError()` calls. No-op when there's no cell or no error.
 */
export function clearRunError(chatId: RunKey | null): void {
  if (chatId == null) return;
  const driver = driverFor(chatId);
  if (driver) return driver.clearError(chatId as number);
  const c = cells.get(chatId);
  if (!c || !c.error) return;
  c.error = '';
  c.errorAction = null;
  emit(c);
}

/**
 * Open or close the optimistic pending-turn bubble on a run cell — the store-side
 * companion of {@link usePendingTurns}, for a host that drives runs itself (like
 * the creation canvas) and so never mounts the conversation hook. The caller opens
 * it with the text just sent and closes it (null) the moment the turn's own row is
 * in the transcript. No-op when there's no cell.
 *
 * A run's START already closes the bubble on the cell (`beginRun`), so this is only
 * needed for failure paths where the run never claims the turn — a refused request,
 * a hold that never releases — and every surface's error path should call it there
 * or the bubble stays up after the turn was given back.
 */
export function setPendingRunTurn(chatId: RunKey | null, turn: PendingTurn | null): void {
  if (chatId == null) return;
  const c = cells.get(chatId);
  if (!c) return;
  c.pendingTurn = turn;
  emit(c);
}

/**
 * Name the model an engine-hosted run (a canvas turn, `startEngineRun`) is serving —
 * the store-side companion of a chat turn's `servedBy`. The engine's own runner never
 * writes this field (only the chat loop's stream handler does, via `liveTurnModel`), so
 * a canvas surface publishes the served model here the moment its route names it; the
 * snapshot then carries `servedBy` exactly as a chat run's does. No-op when there's no
 * cell.
 */
export function setRunServedBy(chatId: RunKey | null, served: { model: string; account?: string } | null): void {
  if (chatId == null) return;
  const c = cells.get(chatId);
  if (!c) return;
  c.servedBy = served ? { model: served.model, ...(served.account ? { account: served.account } : {}) } : null;
  emit(c);
}

/**
 * Ask the human about one tool call and wait for the answer — the ONE way a pending
 * confirmation is raised on a chat's run cell.
 *
 * It exists as a function rather than as four lines inside the tool loop because the
 * loop is no longer the only thing that needs to ask. A sub-agent delegated by a run
 * executes in its own nested loop, and a child that could not reach this channel was a
 * child that could only ever read — which is why local delegation was investigation-only
 * until this became callable from outside.
 *
 * The resolver lives on the CELL, so whichever Brain instance is mounted answers it —
 * including one that navigated in after the question was asked. Answered by
 * {@link resolveRunConfirm}; a Stop unwinds it as a decline so nothing waits forever.
 *
 * Returns false immediately when the run for this chat is driven by ANOTHER process
 * (a run driver is installed): the confirming UI belongs to whoever owns the loop, and
 * a caller here has no channel to it. Declining is the safe answer — the action simply
 * does not happen.
 */
export function requestRunConfirm(
  chatId: RunKey,
  req: { name: string; args: unknown; evidence?: string },
  opts?: { step?: number },
): Promise<boolean> {
  if (driverFor(chatId)) return Promise.resolve(false);
  const c = getCell(chatId);
  return new Promise<boolean>((resolve) => {
    c.pendingConfirm = { name: req.name, args: req.args, ...(req.evidence ? { evidence: req.evidence } : {}) };
    c.confirmResolver = resolve;
    // Waiting on a HUMAN, not on us. The indicator must stop animating as though work
    // is happening — nothing advances until the user answers.
    c.activity = {
      ...toolActivity(req.name, req.args, opts?.step ?? c.activity?.step ?? 0, Date.now()),
      phase: 'awaiting',
    };
    emit(c);
  });
}

/** Resolve a pending human-in-the-loop confirmation. No-op if none is pending. */
export function resolveRunConfirm(chatId: RunKey, ok: boolean): void {
  const driver = driverFor(chatId);
  if (driver) return driver.confirm(chatId as number, ok);
  const c = cells.get(chatId);
  if (!c || !c.confirmResolver) return;
  const resolve = c.confirmResolver;
  c.confirmResolver = null;
  c.pendingConfirm = null;
  emit(c);
  resolve(ok);
}

/**
 * Mirror a run that is executing in ANOTHER process into this store's cell, so every
 * local reader — the conversation hook, the timeline, `getGlobalRunState` — sees it
 * exactly as it would see an in-process run. The only writer of a cell that no local
 * loop owns; a locally running cell is never overwritten (the local loop is the
 * truth for it). `trace` is taken as sent: the remote side decides how much of its
 * bounded trace to ship (see the VS Code host's delta relay).
 */
export function applyRemoteRun(chatId: RunKey, snapshot: BrainRunSnapshot): void {
  const c = getCell(chatId);
  if (c.abort) return; // an in-process loop owns this cell
  c.running = snapshot.running;
  c.streamingText = snapshot.streamingText;
  c.error = snapshot.error;
  c.errorAction = snapshot.errorAction;
  c.pendingConfirm = snapshot.pendingConfirm;
  c.messagesEpoch = snapshot.messagesEpoch;
  c.appended = snapshot.appended;
  c.trace = snapshot.trace;
  // A mirrored run's trace is replaced wholesale, so no local run index survives it.
  c.runTraceFrom = 0;
  c.activity = snapshot.activity;
  c.byoUnresolved = snapshot.byoUnresolved;
  c.providerCap = snapshot.providerCap;
  c.turn = snapshot.turn ?? null;
  c.servedBy = snapshot.servedBy ?? null;
  emit(c);
}
