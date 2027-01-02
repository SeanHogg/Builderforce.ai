/**
 * A rename of a board, kept until the replica has it (or, for a board this device does not hold, the server has answered).
 *
 * A page can be left between the blur that commits a title and the IndexedDB write behind it. So the
 * intent is noted in this tab first, under the person AND the board, and dropped once the replica
 * acknowledges it. What is left over belongs to a page that was cut off, and is replayed by the next one
 * (`components/navigation/useBoardRenames`), whichever board is open there.
 *
 * It applies only while the stored title is still one the person replaced: a newer title from another
 * tab or device wins, and the intent is dropped. Renamed twice before the first was acknowledged, the
 * replica may hold either earlier title when the page is left, so the second note answers for both.
 *
 * Imports storage and the rule of what a name is, no more: `lib/pendingWork` calls `adoptRename` from its bind, so the write is handed in.
 */
import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { readSession, readSessionJson, removeSession, sessionKeys, writeSessionReported } from '@/lib/storage';

export interface RenameIntent {
  previous: string;
  title: string;
  /** Titles of the note this one replaced, which the replica may still hold. Absent from a first rename's note. */
  earlier?: string[];
}

const RENAME_PREFIX = 'builderforce:create:rename:';
const keyOf = (owner: string, boardId: string): string => `${RENAME_PREFIX}${owner}:${boardId}`;

/** Whose intents these are: a person in a workspace, or this browser's guest. */
export function renameOwnerOf(user: { id: string | number } | null | undefined, tenant: { id: string | number } | null | undefined): string {
  return user ? `${tenant?.id ?? 'none'}:${user.id}` : 'guest';
}

/** The saves in flight in this page, by key: neither replayed nor judged out of date until they settle. */
const saving = new Map<string, string>();
/** The renames that failed in this page: kept, and left to the next page rather than tried after every commit. */
const failedHere = new Set<string>();

function readIntent(key: string): RenameIntent | null {
  const intent = readSessionJson<Partial<RenameIntent>>(key);
  return typeof intent?.previous === 'string' && typeof intent.title === 'string' && intent.title.trim()
    ? { previous: intent.previous, title: intent.title, ...(Array.isArray(intent.earlier) ? { earlier: intent.earlier } : {}) }
    : null;
}

/** The default a session nobody named is shown with is no name, in whichever language it was noted or is listed now. */
const replaces = ({ previous, earlier = [] }: RenameIntent, storedTitle: string): boolean => {
  const stored = givenBoardName(storedTitle);
  return [previous, ...earlier].some((title) => givenBoardName(title) === stored);
};

export function hasPendingRename(owner: string): boolean {
  return sessionKeys(keyOf(owner, '')).length > 0;
}

/** The intent a page that was cut off left for this board. One that no longer applies is dropped. */
export function renameToReplay(owner: string, boardId: string, storedTitle: string): RenameIntent | null {
  const key = keyOf(owner, boardId);
  if (saving.has(key)) return null;
  const intent = readIntent(key);
  if (intent && replaces(intent, storedTitle)) return failedHere.has(key) ? null : intent;
  removeSession(key);
  return null;
}

const adoptionListeners = new Set<() => void>();
/** Told when a note changed hands: a reader that saw this person had no rename waiting looks again. */
export function subscribeAdoptedRenames(listener: () => void): () => void {
  adoptionListeners.add(listener);
  return () => { adoptionListeners.delete(listener); };
}

/**
 * This person's renames of a board that was JUST bound to their workspace follow it: the ones made as this
 * browser's guest, or by the same person before they had a workspace. Called only by the bind itself
 * (`bindLocalBoard`), which is the proof that the board was nobody's until now and is theirs from here.
 * A note under any other person is not touched. One whose save is still running is adopted too: once that
 * save lands the stored title is no longer the one it replaced, and the note is dropped; if it fails, it is replayed.
 */
export function adoptRename(user: { id: string | number }, tenant: { id: string | number }, boardId: string): void {
  const key = keyOf(renameOwnerOf(user, tenant), boardId);
  let adopted = false;
  for (const owner of [renameOwnerOf(user, null), renameOwnerOf(null, null)]) {
    const from = keyOf(owner, boardId);
    const note = readSession(from);
    // The old note goes only once the new one is kept.
    if (note === null || (readSession(key) === null && !writeSessionReported(key, note))) continue;
    removeSession(from);
    adopted = true;
  }
  if (adopted) for (const listener of [...adoptionListeners]) listener();
}

/** The name to show for a board: what the person typed, while it is on its way to the replica. */
export function titleWithRename(owner: string | null, boardId: string, storedTitle: string): string {
  if (owner === null) return storedTitle;
  const key = keyOf(owner, boardId);
  const intent = readIntent(key);
  return intent && (saving.has(key) || replaces(intent, storedTitle)) ? intent.title : storedTitle;
}

/** Rename a board through `write` (`renameBoard`), whose answer it returns. `owner` is null until the session is known: the intent is then nobody's, and not noted. */
export async function saveRename<T>(owner: string | null, boardId: string, intent: RenameIntent, write: (boardId: string, patch: { title: string }) => Promise<T>): Promise<T> {
  if (owner === null) return write(boardId, { title: intent.title });
  const key = keyOf(owner, boardId);
  const replaced = readIntent(key);
  const earlier = replaced ? [...new Set([...(replaced.earlier ?? []), replaced.previous, replaced.title])].filter((title) => title !== intent.title) : [];
  const note = JSON.stringify({ previous: intent.previous, title: intent.title, ...(earlier.length ? { earlier } : {}) } satisfies RenameIntent);
  writeSessionReported(key, note);
  saving.set(key, note);
  failedHere.delete(key);
  try {
    const answer = await write(boardId, { title: intent.title });
    // A later rename of the same board has its own note by now, and its own save to acknowledge it.
    if (readSession(key) === note) removeSession(key);
    return answer;
  } catch (error) {
    failedHere.add(key);
    throw error;
  } finally {
    if (saving.get(key) === note) saving.delete(key);
  }
}
