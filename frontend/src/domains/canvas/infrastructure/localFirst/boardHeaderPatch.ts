import { givenBoardName, type SessionArea } from '@builderforce/creation-canvas-contract';
import type { ChatMode } from '@/lib/brain';
import type { BoardPayload } from './boardRecords';

/** What a person changes of a board's header. Absent: left as it is. Null takes the name, the folder or the place away. */
export interface BoardHeaderPatch {
  title?: string | null;
  folder?: string | null;
  mode?: ChatMode;
  role?: BoardPayload['role'];
  worldArea?: SessionArea | null;
  putAway?: boolean;
}

/**
 * The fields of the header that `patch` sets, and only those. `role` is not one of them: it is the server's word, which the caller
 * compares with the one the board has. `now`: when a draft is put away.
 */
export function boardHeaderChanges({ title, folder, mode, worldArea, putAway }: BoardHeaderPatch, now: () => Date = () => new Date()): BoardPayload {
  const changes: BoardPayload = {};
  const name = givenBoardName(title)?.slice(0, 80);
  if (name || title === null) changes.title = name;
  // A move replaces the server's last word on the folder too, or that would go on being shown. null: in no folder.
  if (folder !== undefined) Object.assign(changes, { folder: folder?.trim().slice(0, 120) || null, serverFolder: undefined });
  if (mode) changes.mode = mode;
  if (worldArea !== undefined) changes.worldArea = worldArea;
  if (putAway !== undefined) changes.putAway = putAway ? now().toISOString() : null;
  return changes;
}
