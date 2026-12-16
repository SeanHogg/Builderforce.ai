/**
 * A run's DELEGATED CHILDREN, on the owner's cell: every child a host starts for the run (`spawn_agent`'s clone, run on its own
 * cell) is listed on the owner's snapshot with its role, its label and whether it is still working, so an observer (the web's
 * Agent World) can show the sub-agents of the run it watches. Session memory only: never persisted, reset when the owner's next
 * run begins (`beginRun`).
 */
import { emit, getCell } from './runCells';
import { holdIfOwnerPaused, releaseChildPause } from './runPause';
import type { RunChild, RunChildState } from './runSnapshotTypes';
import type { RunKey } from './runTypes';

/** What a host knows of a child it starts: its own run key, the role its slice fills and what it was asked to do. */
export interface RunChildStart {
  key: RunKey;
  role: string;
  label: string;
}

function write(ownerKey: RunKey, next: (children: readonly RunChild[]) => RunChild[]): void {
  const c = getCell(ownerKey);
  // Copy-on-write: the snapshot's list is a new array whenever a child changes.
  c.children = next(c.children);
  emit(c);
}

/**
 * A child of `ownerKey` started: listed as running (a child started again under the same key replaces its entry). A child that
 * starts while its owner is paused starts held, and is released with the owner (`runPause.ts`).
 */
export function beginRunChild(ownerKey: RunKey, child: RunChildStart): void {
  holdIfOwnerPaused(child.key, ownerKey);
  write(ownerKey, (children) => [...children.filter((known) => known.key !== child.key), { ...child, ownerKey, state: 'running' }]);
}

/** A child of `ownerKey` ended, done or failed. A child never listed is not added. */
export function endRunChild(ownerKey: RunKey, key: RunKey, state: Exclude<RunChildState, 'running'>): void {
  releaseChildPause(key);
  if (!getCell(ownerKey).children.some((known) => known.key === key)) return;
  write(ownerKey, (children) => children.map((known) => (known.key === key ? { ...known, state } : known)));
}

/**
 * Run one child of `ownerKey` listed on the owner's snapshot for as long as it works: `running` while `work` is in flight, then
 * `done`, or `failed` when it throws (the error is rethrown to the caller, who reports it).
 */
export async function trackRunChild<T>(ownerKey: RunKey, child: RunChildStart, work: () => Promise<T>): Promise<T> {
  beginRunChild(ownerKey, child);
  let state: Exclude<RunChildState, 'running'> = 'failed';
  try {
    const result = await work();
    state = 'done';
    return result;
  } finally {
    endRunChild(ownerKey, child.key, state);
  }
}
