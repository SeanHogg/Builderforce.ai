/**
 * WHEN A DRAFT THAT WAS PUT AWAY IS DELETED FOR GOOD: a day after it was, and never while a page is open that can bring it back or has it
 * open. Work on it brings it back by itself (`boardCommit.ts`), and so does a workspace that takes it in (`boardBind.ts`).
 *
 * The page that puts a draft away shares a Web Lock on it until it brings it back or closes, and a page that opens one until it leaves
 * it, however long that takes; the browser ends the lock with the page. Where there are no Web Locks nobody can know of the other
 * pages, so nothing is deleted there.
 */

import type { EntityDestination } from '@builderforce/local-first';
import { defaultLeaseLockManager, shareWebLock, tryWebLock } from '@builderforce/local-first/indexed-db';
import type { BoardPayload } from './boardRecords';

/** For how long a draft stays after it was put away, whatever page is open. */
export const PUT_AWAY_GRACE_MS = 24 * 60 * 60 * 1000;

const lockOf = (boardId: string): string => `builderforce:put-away:${boardId}`;

/** Keeps the draft from being deleted until the answer is called, together with every other page that does. One being deleted now is waited for. */
export async function keepDraft(boardId: string): Promise<() => void> {
  const locks = defaultLeaseLockManager();
  return (locks && await shareWebLock(locks, lockOf(boardId))) ?? (() => undefined);
}

/** The drafts this page can bring back. */
const held = new Map<string, () => void>();

/** Call before the draft is put away: from then on no page deletes it. */
export async function holdPutAway(boardId: string): Promise<void> {
  if (held.has(boardId)) return;
  const release = await keepDraft(boardId);
  // Asked for twice at once: one is enough.
  if (held.has(boardId)) release(); else held.set(boardId, release);
}

/** Call once the draft is back. */
export function releasePutAway(boardId: string): void {
  held.get(boardId)?.();
  held.delete(boardId);
}

/** What says whether a draft's time is over: a board's list entry, or its header. */
export interface PutAwayDraft { destination: EntityDestination; putAway?: BoardPayload['putAway']; updatedAt: string }

/** Whether its time is over. One that does not say when it was put away counts from its last change. A workspace's board is no draft. */
export function putAwayExpired({ destination, putAway, updatedAt }: PutAwayDraft, now: number): boolean {
  return destination.kind === 'unbound' && Boolean(putAway) && now - Date.parse(typeof putAway === 'string' ? putAway : updatedAt) >= PUT_AWAY_GRACE_MS;
}

/** Runs `work` when no page keeps this draft, and lets none begin to until it is done. */
export async function unlessKept(boardId: string, work: () => Promise<void>): Promise<void> {
  const locks = defaultLeaseLockManager();
  const release = locks && await tryWebLock(locks, lockOf(boardId));
  if (!release) return;
  try { await work(); } finally { release(); }
}
