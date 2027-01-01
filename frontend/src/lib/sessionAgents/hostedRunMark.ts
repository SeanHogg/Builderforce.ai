/**
 * Which runs this BROWSER is working on, so a run left behind by a reload or a closed tab is known at once.
 *
 * The tab that hosts a run holds a Web Lock named after it, which the browser drops when that tab goes; the run's id is also
 * noted in local storage until it ends. Noted, and its lock free: nobody is working on it. A run another browser hosts is never
 * noted here, and only the API can say it went silent.
 */
import { defaultLeaseLockManager, type LeaseLockManager } from '@builderforce/local-first/indexed-db';
import { recordedFailure } from '@/lib/reportError';
import { readLocal, removeLocal, writeLocalReported } from '@/lib/storage';

const noteKey = (runId: number) => `builderforce:session-agent-run:${runId}`;
/** Where Web Locks are missing, only this tab can be asked. */
const hostedInTab = new Set<number>();

/** Note that this tab works on `runId`. Returns the release; `keepNote`: the run's end was never stored, so it is still open and left behind. */
export function markHosted(runId: number, locks: LeaseLockManager | undefined = defaultLeaseLockManager() ?? undefined): (keepNote?: boolean) => void {
  hostedInTab.add(runId);
  writeLocalReported(noteKey(runId), '1');
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  void locks?.request(noteKey(runId), { ifAvailable: true }, () => held).catch(recordedFailure('Marking a hosted agent run', undefined));
  return (keepNote = false) => {
    hostedInTab.delete(runId);
    if (!keepNote) removeLocal(noteKey(runId));
    release();
  };
}

/** True when this browser started working on `runId` and no tab of it still is. */
export async function wasLeftBehind(runId: number, locks: LeaseLockManager | undefined = defaultLeaseLockManager() ?? undefined): Promise<boolean> {
  if (hostedInTab.has(runId) || readLocal(noteKey(runId)) === null) return false;
  if (!locks) return true;
  let free = false;
  await locks.request(noteKey(runId), { ifAvailable: true }, (lock) => { free = lock !== null; });
  return free;
}

/** Forget a run that is over, however it ended. */
export function forgetRun(runId: number): void {
  if (!hostedInTab.has(runId)) removeLocal(noteKey(runId));
}
