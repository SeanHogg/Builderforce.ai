/**
 * A branch's rooms coming home. A room the branch holds at a lower version than its parent (an older app wrote it there) must not
 * replace the parent's by default: the review offers the parent's, and only a person's own choice of the branch's is declared to the
 * server, which otherwise keeps the stored room (`contentKeepingStoredRoom`, the same rule asked here).
 */
import { contentKeepingStoredRoom, declareRoomSupport } from '@builderforce/creation-canvas-contract';
import type { MergeItem } from './canvasBoardTypes';

/** What the review starts on: the branch's version, unless that would take levels, layers or bindings from the parent's room. */
export function defaultMergeChoice({ source, target }: Pick<MergeItem, 'source' | 'target'>): MergeItem['choice'] {
  return target && contentKeepingStoredRoom(target.data, { kind: source.data.kind, content: source.data }) ? 'parent' : 'branch';
}

/** `objects` with support declared on the rooms a person took from the branch although the review offered the parent's. */
export function declareChosenRooms<T extends { id: string; kind: string }>(items: readonly MergeItem[], objects: readonly T[]): T[] {
  const chosen = new Set(items.filter((item) => item.choice === 'branch' && defaultMergeChoice(item) === 'parent').map((item) => item.target?.id));
  return objects.map((object) => (chosen.has(object.id) ? declareRoomSupport(object) : object));
}
