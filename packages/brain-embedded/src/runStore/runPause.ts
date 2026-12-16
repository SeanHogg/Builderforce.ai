/**
 * The run store's PAUSE / RESUME — Stop's sibling (`runStop.ts`). A run is held at its next safe step boundary (the kernel's
 * `PauseGate`, one per cell, awaited in `@builderforce/agent-loop`) and goes on from exactly there on Resume. Every surface reads
 * `snapshot.paused`; every host's control (the composer's Pause beside Stop, the Agent World's chip) calls {@link pauseRun} /
 * {@link resumeRun} — the editor's webview through its run driver, so the host that owns the loop holds it.
 *
 * A pause CASCADES: the run's delegated children (`runChildren.ts`, plus whatever a host registers through
 * {@link registerRunDescendants}) are held with it and released with it, and a child that starts under a paused owner starts
 * held ({@link holdIfOwnerPaused}). Stop still ends everything: it releases the gate (`releaseRunPause`), and the aborted run
 * unwinds as a cancel.
 */

import { cells, emit, getCell } from './runCells';
import { driverFor } from './runDriverFor';
import type { RunCell } from './runCell';
import type { RunKey } from './runTypes';

/** Who else knows a run's live descendants (the editor's child registry). Each answers for the keys it owns. */
type DescendantsOf = (key: RunKey) => readonly RunKey[];
const descendantSources = new Set<DescendantsOf>();

/** A host whose sub-agents are not listed on the run store's cells registers how to find a run's live descendants. Returns an unregister. */
export function registerRunDescendants(source: DescendantsOf): () => void {
  descendantSources.add(source);
  return () => {
    descendantSources.delete(source);
  };
}

/** The run's live descendants, from every source, each once: the store's own child lists (recursively) and the registered sources. */
function liveDescendants(key: RunKey): RunKey[] {
  const found: RunKey[] = [];
  const seen = new Set<RunKey>([key]);
  const visit = (owner: RunKey): void => {
    const listed = (cells.get(owner)?.children ?? []).filter((child) => child.state === 'running').map((child) => child.key);
    const registered = [...descendantSources].flatMap((source) => source(owner));
    for (const child of [...listed, ...registered]) {
      if (seen.has(child)) continue;
      seen.add(child);
      found.push(child);
      visit(child);
    }
  };
  visit(key);
  return found;
}

/** A cell the kernel is running (or about to run) in this process: the only kind a pause can hold. */
const pausable = (c: RunCell | undefined): c is RunCell => !!c && c.pausable && !c.abort?.signal.aborted;

function setPaused(key: RunKey, paused: boolean, force = false): boolean {
  const c = force ? getCell(key) : cells.get(key);
  if (!c || (paused && !force && !pausable(c))) return false;
  const changed = paused ? c.pause.pause() : c.pause.resume();
  if (changed) emit(c);
  return changed;
}

/**
 * Hold a run at its next safe step boundary, with every live descendant. Never mid tool call or mid stream: a call in flight
 * finishes first. A run another process executes (the editor's webview) is paused there, through its driver. Returns whether
 * the run itself was paused by this call.
 */
export function pauseRun(key: RunKey): boolean {
  const driver = driverFor(key);
  if (driver) {
    driver.pause?.(key as number);
    return driver.pause !== undefined;
  }
  const paused = setPaused(key, true);
  // Pressed again on a run already held: its children are (re)held too, never left running under a paused owner. A child listed
  // but not started yet (a reviewer waiting for the writers, a model still being picked) is held before its run begins: it waits
  // at its first step. A running child the kernel does not run here (an engine run) cannot be held and is left alone.
  if (paused || isRunPaused(key)) for (const child of liveDescendants(key)) setPaused(child, true, !cells.get(child)?.running);
  return paused;
}

/** Let a held run go on from where it stopped, releasing every descendant its pause held. Returns whether it was paused. */
export function resumeRun(key: RunKey): boolean {
  const driver = driverFor(key);
  if (driver) {
    driver.resume?.(key as number);
    return driver.resume !== undefined;
  }
  const resumed = setPaused(key, false);
  for (const child of liveDescendants(key)) setPaused(child, false);
  return resumed;
}

/** Pause or resume, as the control's state says: the ONE verb a toggle calls. */
export function setRunPaused(key: RunKey, paused: boolean): boolean {
  return paused ? pauseRun(key) : resumeRun(key);
}

/** Whether this process can pause `key`'s run: always in-process; through a run driver only when it carries both verbs. */
export function canPauseRun(key: RunKey): boolean {
  const driver = driverFor(key);
  return !driver || (driver.pause !== undefined && driver.resume !== undefined);
}

/**
 * Whether a Pause / Resume control for `key` would do something: a kernel run is live on it that this process can hold (its
 * snapshot reads `pausable`, mirrored from the process that runs it), or it is held now. The ONE rule every control reads (the
 * composer's `useRunPause`, both hosts' Agent World chips), so none offers a Pause that does nothing (a local ACP agent's turn).
 */
export function canHoldRun(key: RunKey | null): boolean {
  const snapshot = key == null ? undefined : cells.get(key)?.snapshot;
  return !!snapshot && (snapshot.pausable === true || snapshot.paused === true) && canPauseRun(key!);
}

/** Whether the run is held (a mirrored run reads its owner process's state). */
export function isRunPaused(key: RunKey | null): boolean {
  return key != null && (cells.get(key)?.pause.paused ?? false);
}

/**
 * A child that starts while its owner is paused starts held: it waits at its first step boundary until the owner resumes.
 * Called by every host where a child is started (`beginRunChild`, the editor's child host).
 */
export function holdIfOwnerPaused(childKey: RunKey, ownerKey: RunKey): void {
  if (isRunPaused(ownerKey)) setPaused(childKey, true, true);
}

/**
 * The run is over or stopped: its gate opens (a waiting kernel goes on, to unwind) and the snapshot stops reading "paused".
 * Called by Stop and by every run's settle, so a pause never outlives its run.
 */
export function releaseRunPause(c: RunCell): void {
  if (c.pause.resume()) emit(c);
}

/** A child settled (done, failed, or refused before its run began): a hold taken before it started never outlives it. */
export function releaseChildPause(key: RunKey): void {
  const c = cells.get(key);
  if (c) releaseRunPause(c);
}
