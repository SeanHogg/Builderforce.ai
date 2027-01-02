import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { isTermsGate } from '@/lib/errors/termsGateEvent';
import { canSucceedLater } from '@/lib/errors/transportFailure';
import { invalidateRecentCanvases, recordServerTitle, reportStudioFailure, updateLocalCreationSession } from '@/lib/pendingWork';
import { isPlanLimitError, isPurchaseRequiredError } from '@/lib/planLimitError';

export type RenameOutcome =
  | { kind: 'device' }
  | { kind: 'server' }
  /** What was typed is the name of a session nobody named, which is none: the board keeps the one it had. */
  | { kind: 'kept' }
  /** The server did not take the name: the board keeps the one it had. */
  | { kind: 'refused'; error: unknown };

/** How long the server may take over a name before the request counts as unanswered. */
const RENAME_REQUEST_TIMEOUT_MS = 10_000;

/** The renames asked of the server and not finished, oldest first. `done` gives the name the server took. */
const requests = new Set<{ boardId: string; done: Promise<string> }>();

/**
 * One board's names are sent one after another, so the one typed last is the one the server applies last.
 * `held` is the name this device's copy had when the rename was made; the name sent before this one replaced it.
 */
async function renameOnServer(boardId: string, title: string | null, held: string | undefined): Promise<void> {
  const send = async (known: string | undefined): Promise<string> => {
    const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(RENAME_REQUEST_TIMEOUT_MS) : undefined;
    const { title: taken } = await creationSessionsApi.update(boardId, { title }, { signal });
    invalidateRecentCanvases();
    // The name is the server's by now: a device copy that could not be written is reported, and the next read-in brings it.
    await recordServerTitle(boardId, taken, known).catch((error: unknown) => reportStudioFailure('renameBoard.device', error));
    return taken;
  };
  const before = [...requests].filter((request) => request.boardId === boardId).at(-1);
  // Without a copy at the time (`held` undefined) the name before says nothing about one either.
  const request = {
    boardId,
    done: before ? before.done.then((taken) => send(held === undefined ? undefined : taken), () => send(held)) : send(held),
  };
  requests.add(request);
  try {
    await request.done;
  } finally {
    requests.delete(request);
  }
}

/**
 * Whether the server said nothing about the NAME: an expired session, terms to accept first, a timeout, a limit on
 * requests, a server fault, or no whole answer at all (an error with no status, except the two a 402 becomes).
 * The same name can be taken later.
 */
function isUnanswered(error: unknown): boolean {
  if (isPlanLimitError(error) || isPurchaseRequiredError(error)) return false;
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  return status === undefined || status === 401 || canSucceedLater(status) || isTermsGate(status, code);
}

/**
 * RENAME A BOARD — the one way, for the rail, the library and the World alike.
 *
 * The device first: a board it holds is renamed in its header, which is journaled, so the server hears it
 * too, offline or not. Whether it can is asked of the store at the moment of the write, never of a list read
 * earlier. Only a name the device cannot send is asked of the server directly.
 * Rejects when the name reached neither: the device's own write failed, or the request got no answer about it.
 * `title` null takes the name away, as it was before somebody gave it its first one.
 */
export async function renameBoard(boardId: string, patch: { title: string | null }): Promise<RenameOutcome> {
  if (patch.title !== null && givenBoardName(patch.title) === undefined) return { kind: 'kept' };
  const ask = await updateLocalCreationSession(boardId, patch);
  if (!ask) return { kind: 'device' };
  try {
    await renameOnServer(boardId, patch.title, ask.title);
  } catch (error) {
    if (isUnanswered(error)) throw error;
    return { kind: 'refused', error };
  }
  return { kind: 'server' };
}
