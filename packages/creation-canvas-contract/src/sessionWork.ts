/**
 * What a person does to a whole session from the World, as the API and its clients say it: what is in one, merging two into one,
 * deleting one, and taking either back. Types and the two small rules both sides apply. Pure.
 */

import type { PlacedSessionArea } from './sessionArea.js';

/** One object of a session, as a list of them shows it. */
export interface SessionObjectRow { id: string; title: string; kind: string }

/** What `GET /api/creation-sessions/:id/contents` answers: what a person is told before they merge or delete the session. */
export interface SessionContents {
  id: string;
  title: string;
  /** Changes with everything that is written to the session. Sent back with a merge, which is refused when it is no longer the same. */
  stamp: string;
  objects: SessionObjectRow[];
  messages: number;
  links: number;
  /** The agents assigned to it. */
  agents: { ref: string; name: string | null }[];
  /** An agent works in it now. */
  running: boolean;
  /** The person may rename, move and merge it. */
  canEdit: boolean;
  /** The person may delete it. */
  canDelete: boolean;
}

/** How far the objects of the session that is merged in are moved on the board, px. */
export interface BoardShift { x: number; y: number }

/** `POST /api/creation-sessions/:id/merge`: `sourceSessionId` goes into `:id`, which keeps its id. */
export interface SessionMergeRequest {
  sourceSessionId: string;
  /** Whose name the merged session has. Absent: its own. */
  keepNameOf?: string;
  /** Where the merged session stands. Absent: where it stood. */
  area?: PlacedSessionArea;
  shift?: BoardShift;
  /** Both sessions as they were read. Absent: whatever they are now. */
  stamps?: { target: string; source: string };
}

export interface SessionMergeResponse {
  session: { id: string; title: string; revision: number };
  mergedSessionId: string;
  /** Names this merge to `POST /:id/unmerge`. */
  mergeId: string;
}

/** Why a session could not be merged, deleted or brought back. */
export const SESSION_REFUSALS = ['session_running', 'session_changed', 'session_area_overlap', 'session_too_large', 'session_not_active'] as const;
export type SessionRefusal = (typeof SESSION_REFUSALS)[number];
export const isSessionRefusal = (value: unknown): value is SessionRefusal => (SESSION_REFUSALS as readonly unknown[]).includes(value);

/** What a person typed is the session's name: capitals and spaces around it do not count. */
export const confirmsSessionName = (typed: string, title: string): boolean => {
  const plain = (text: string) => text.trim().toLowerCase();
  return plain(title) !== '' && plain(typed) === plain(title);
};

/** The corner of a board its objects begin at, px. */
type Corner = { minX: number; minY: number } | null;

/**
 * How far the objects of a second session move on the first one's board, so that each stands on the ground where its session stood.
 * A board's first corner stands at its area's corner, so the two corners and the two areas say it. `perPx`: ground units one px is.
 */
export function mergeShift(
  first: { area: { x: number; y: number }; corner: Corner }, second: { area: { x: number; y: number }; corner: Corner }, perPx: number,
): BoardShift {
  const away = (ground: number) => ground / perPx;
  return {
    x: Math.round((first.corner?.minX ?? 0) + away(second.area.x - first.area.x) - (second.corner?.minX ?? 0)),
    y: Math.round((first.corner?.minY ?? 0) + away(second.area.y - first.area.y) - (second.corner?.minY ?? 0)),
  };
}
