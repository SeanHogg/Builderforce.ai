/**
 * The run store's STOP controls — Stop a chat's run, the Stop that reaches a run still setting up,
 * the watchers a sequencing host holds across the gaps between runs, and the hooks that drop what
 * a Stop ends. Re-exported through `runControl.ts` (and so `brainRunStore.ts`), which owns the rest
 * of the observe-and-control surface.
 */

import { stepRow } from '@builderforce/agent-loop';
import type { BrainMessage } from '../types';
import type { BrainTraceEvent } from '../brainTriage';
import { drainRunSteering } from '../runSteering';
import { forgetPendingWords } from '../pendingWords';
import { STOPPED_TURN_STEP, stoppedBeforeStartRow } from '../stoppedTurn';
import { errorMessage } from '../pageEngines/types';
import { cells, emit, getCell, nowIso, pushTrace, recordAppended } from './runCells';
import { driverFor } from './runDriverFor';
import { releaseRunPause } from './runPause';
import { stoppedTurnOf } from './turnPersistence';
import type { BrainRunPersistence, RunKey } from './runTypes';

/**
 * A run the Stop reached while it was still setting up, before its loop started — the ONE
 * place both the conversation (`launch`) and the editor's host (`runTurn`) settle it:
 *  - the same {@link STOPPED_TURN_STEP} a mid-run Stop records, so the run journal reads it
 *    as cancelled (not completed) and the diagnostics count it as a stop;
 *  - an answer row after the person's saved turn (`stoppedBeforeStartRow`), or a reopened
 *    chat (the auto-reply on load, Retry) would start that work after all.
 * Best-effort: the run did not start either way. Resolves to the saved row, if any.
 */
export async function stopBeforeStart(runKey: RunKey, chatId: RunKey, persistence: Pick<BrainRunPersistence, 'sendMessages'>, still: () => boolean = () => true, runId?: string): Promise<BrainMessage | undefined> {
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
  } catch (error) {
    // Best-effort (the run did not start either way), but the reason is reported, not swallowed.
    reportStoppedRowFailure(error);
    return undefined;
  }
}

/** Where the stopped-before-start row's failed save goes: one line, in the shape of `pageEngines/engineFailure.ts`. */
function reportStoppedRowFailure(error: unknown): void {
  console.warn(`BuilderForce run store: the stopped-before-start row was not saved (${errorMessage(error)})`);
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
    // A paused run that is stopped ends cleanly: the gate opens, the kernel sees the abort and unwinds as a cancel. Before the
    // running check, so a child held before its run began (`holdIfOwnerPaused`) is released by its tree's Stop too.
    releaseRunPause(c);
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
