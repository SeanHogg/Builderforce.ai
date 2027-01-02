/**
 * WHETHER THE WORKSPACE HAS ALL OF A BOARD — asked before something is done there to the board as a whole (a merge), which works on what
 * the workspace holds and never sees an edit still waiting on this device. The World and the library ask here.
 *
 * The store and the board library are loaded on use: this is reached from every page with a list of sessions.
 */
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { reportStudioFailure } from '@/lib/pendingWork';

/** How long a merge waits for the last edits to go up. */
const SEND_LIMIT_MS = 10_000;

const mayBeSent = (): boolean => mayPushBoards() && (typeof navigator === 'undefined' || navigator.onLine !== false);

/** Sends what this device still owes of these boards, and answers whether the workspace has all of it, within `limitMs`. Rejects when the store could not be read. */
export async function boardsAreSent(boardIds: readonly string[], limitMs = SEND_LIMIT_MS): Promise<boolean> {
  const [{ getStudioRuntime }, { hasPendingFor }, { activeBoardSession }, { saveWaiting }] = await Promise.all([
    import('@/lib/localFirst/studioRuntime'),
    import('@/domains/canvas/infrastructure/localFirst/boardReplica'),
    import('@/domains/canvas/infrastructure/localFirst/boardSession'),
    import('@/domains/canvas/infrastructure/localFirst/waitingSaves'),
  ]);
  // What the open board could not even save here cannot be sent; the board has said so itself.
  const saved = await Promise.allSettled(boardIds.map(saveWaiting));
  if (saved.some(({ status }) => status === 'rejected')) return false;
  const runtime = await getStudioRuntime();
  // Without a store no edit waits on this device.
  if (!runtime) return true;
  const { store, driver } = runtime;
  const allSent = async (): Promise<boolean> => {
    for (const id of boardIds) if (activeBoardSession(id)?.busy() || await hasPendingFor(store, id)) return false;
    return true;
  };
  if (await allSent()) return true;
  if (!mayBeSent()) return false;
  return new Promise<boolean>((resolve, reject) => {
    let unsubscribe: (() => void) | undefined;
    const settle = (finish: () => void): void => { clearTimeout(timer); unsubscribe?.(); finish(); };
    const look = (last = false): void => {
      allSent().then((sent) => { if (sent || last) settle(() => resolve(sent)); }, (error: unknown) => settle(() => reject(error)));
    };
    const timer = setTimeout(() => look(true), limitMs);
    unsubscribe = driver.subscribe(() => look());
    void driver.syncNow().then(() => look(), (error: unknown) => settle(() => reject(error)));
  });
}

/** Boards that were deleted are back: what was changed here meanwhile is sent after all. Never rejects. */
export async function sendAfterReturn(boardIds: readonly string[]): Promise<void> {
  try {
    const [{ getStudioRuntime }, { resendAfterReturn }] = await Promise.all([
      import('@/lib/localFirst/studioRuntime'),
      import('@/domains/canvas/infrastructure/localFirst/deletedBoardResend'),
    ]);
    const runtime = await getStudioRuntime();
    if (!runtime) return;
    // A round that is under way may still bring a refusal.
    await runtime.driver.syncNow();
    for (const id of boardIds) await resendAfterReturn(runtime.store, id);
    runtime.driver.trigger();
  } catch (error) {
    await reportStudioFailure('boardsSent.afterReturn', error);
  }
}
