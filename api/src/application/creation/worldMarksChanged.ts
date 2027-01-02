/**
 * After a board is written, the cached World lists are read again only where what stands on its ground is not what they tell: nearly
 * every write changes words, and those are in none of them. Every writer of a board's preview says here what it was and what it is.
 */
import { readSessionMarkRefs, readSessionMarks, type StoredSessionMarks } from '@builderforce/creation-canvas-contract';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { worldSessionsChanged } from './worldSessionsVersion';

/** The same for two lists of the same entries, in whatever order they come. */
const toldBy = (entries: readonly unknown[] | null): string => JSON.stringify(entries?.map((entry) => JSON.stringify(entry)).sort() ?? null);

/** `before`: the preview that was stored. Never throws (`worldSessionsChanged`). */
export async function worldMarksChanged(env: CacheEnv, tenantId: number, before: unknown, now: StoredSessionMarks): Promise<void> {
  const same = toldBy(readSessionMarks(before)) === toldBy(now.marks) && toldBy(readSessionMarkRefs(before)) === toldBy(now.markRefs);
  if (!same) await worldSessionsChanged(env, tenantId);
}
