// No 'use client': mounted only from inside the `CreationCanvas` client boundary.
import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { boardToGround, type BoardOrigin, type WorldPeople, type WorldPerson } from '@builderforce/knowledge-graph-view';
import { useBoardPlace } from './boardPlace';
import { presenceColor } from '@/lib/canvas/presenceColor';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { resolveExportColor } from '@/lib/creation/exportColors';
import { useCanvasRefsSlice } from '../canvasBoardSlices';
import { useCanvasPresenceGroup } from '../canvasRuntimeContext';

/** What the World needs of a session member. Position comes from the relay, the name from the roster (`lib/canvas/livePresence` merges them). */
export interface WorkingMember {
  userId: string;
  displayName: string | null;
  cursor?: { x?: number; y?: number } | null;
  selection?: readonly string[];
  typing?: boolean;
}

/** Where a member points, board px; null without a live pointer (one that left the board is published without coordinates, not as a zero). */
function pointerOf({ cursor }: WorkingMember): { x: number; y: number } | null {
  return typeof cursor?.x === 'number' && typeof cursor.y === 'number' ? { x: cursor.x, y: cursor.y } : null;
}

/** Everybody else with something to show: a pointer or a selection. The reader's own pointer is real and is never drawn. */
export function peopleAtWork(members: readonly WorkingMember[], selfId: string | null, nameOf: (member: WorkingMember) => string, colourOf: (userId: string) => string, origin?: BoardOrigin): WorldPerson[] {
  return members.flatMap((member) => {
    const pointer = pointerOf(member);
    const selected = member.selection ?? [];
    if (member.userId === selfId || (!pointer && !selected.length)) return [];
    return [{ id: member.userId, name: nameOf(member), colour: colourOf(member.userId), at: pointer && boardToGround(pointer, origin), selected: selected.map(objectPlaceId) }];
  });
}

/** The World's people, held outside React: a pointer moves many times a second, and only what draws it may follow. */
export interface PeopleStore extends WorldPeople { publish(people: readonly WorldPerson[]): void }

export function createPeopleStore(): PeopleStore {
  let people: readonly WorldPerson[] = [];
  const fns = new Set<() => void>();
  return {
    read: () => people,
    subscribe: (fn) => { fns.add(fn); return () => { fns.delete(fn); }; },
    publish: (next) => {
      if (!next.length && !people.length) return;
      people = next;
      for (const fn of fns) fn();
    },
  };
}

/** Reads who is live and tells the store. It draws nothing, so a presence tick renders this alone and not the World's host. */
export function WorldPeopleFeed({ store }: { store: PeopleStore }) {
  const t = useTranslations('creationCanvas');
  const { liveMembers, presenceSelfId } = useCanvasPresenceGroup();
  const { shellRef } = useCanvasRefsSlice();
  const { origin } = useBoardPlace();
  useEffect(() => {
    store.publish(peopleAtWork(liveMembers ?? [], presenceSelfId,
      (member) => `${member.displayName || t('collaborator')}${member.typing ? ` ${t('cursorTyping')}` : ''}`,
      // The presence tokens are the canvas's own: they are read where they are declared.
      (userId) => resolveExportColor(presenceColor(userId), shellRef?.current), origin));
  }, [liveMembers, origin, presenceSelfId, shellRef, store, t]);
  return null;
}
