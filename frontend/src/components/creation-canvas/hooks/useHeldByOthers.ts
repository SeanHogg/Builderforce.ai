/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo } from 'react';

interface SelectingMember { userId: string; selection?: readonly string[] }

/** The objects other people hold: the one object each of them has selected, as selecting one takes its lease (`useCanvasObjectLock`). Sorted. */
export function heldObjectIds(members: readonly SelectingMember[], selfId: string | null): string[] {
  const held = new Set(members.flatMap(({ userId, selection }) => (userId !== selfId && selection?.length === 1 ? [selection[0]!] : [])));
  return [...held].sort();
}

/** The same set until what is held changes: a pointer that moves many times a second re-renders nobody who reads it. */
export function useHeldByOthers(members: readonly SelectingMember[], selfId: string | null): ReadonlySet<string> {
  const key = JSON.stringify(heldObjectIds(members, selfId));
  return useMemo(() => new Set(JSON.parse(key) as string[]), [key]);
}
