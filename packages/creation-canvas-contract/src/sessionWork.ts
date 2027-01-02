/**
 * What a person does to a whole session from the World, as the API and its clients say it: what is in one, merging two into one,
 * deleting one, and taking either back. Types and the two small rules both sides apply. Pure.
 */

import type { PlacedSessionArea } from './sessionArea.js';

/** One object of a session, as a list of them shows it. */
export interface SessionObjectRow { id: string; title: string; kind: string }

/** Somebody who is in a session. */
export interface SessionPerson { id: string; name: string | null }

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
  /** Everyone who is in it. */
  people: SessionPerson[];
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

/** The most sessions one request of the library merges, the one that stays among them. */
export const SESSION_MERGE_MAX = 25;
/** The most sessions one request of the library deletes, archives or brings back. */
export const SESSION_BULK_MAX = 100;

export interface SessionMergeResponse {
  session: { id: string; title: string; revision: number };
  mergedSessionId: string;
  /** Names this merge to `POST /:id/unmerge`. */
  mergeId: string;
}

/** Who is in one of `sources` and not in the target. A merge adds nobody to the merged session, so they will not see it. */
export function leftOutOfMerge(target: readonly SessionPerson[], sources: readonly (readonly SessionPerson[])[]): SessionPerson[] {
  const known = new Set(target.map(({ id }) => id));
  return sources.flat().filter(({ id }) => !known.has(id) && known.add(id));
}

/** Their names, as far as they have one. */
export const namesOf = (people: readonly SessionPerson[]): string => people.flatMap(({ name }) => name?.trim() || []).join(', ');

/** Why a session could not be merged, deleted or brought back. `session_area_ground` has the reason in its details (`readAreaGroundRefusal`). */
export const SESSION_REFUSALS = [
  'session_running', 'session_changed', 'session_area_overlap', 'session_area_ground', 'session_too_large', 'session_not_active',
  // Somebody else is editing one of the objects that would go.
  'session_object_held',
] as const;
export type SessionRefusal = (typeof SESSION_REFUSALS)[number];
export const isSessionRefusal = (value: unknown): value is SessionRefusal => (SESSION_REFUSALS as readonly unknown[]).includes(value);

/** The text that tells a person each of them, by its name in the World's table (`SessionsCopy`; `agentWorldShell` in the web's catalogs). */
export const SESSION_REFUSAL_TEXTS = {
  session_running: 'sessionRunningProblem', session_changed: 'sessionChanged', session_area_overlap: 'groundOthers', session_area_ground: 'sessionNoRoom',
  session_too_large: 'sessionTooLarge', session_not_active: 'sessionNotActive', session_object_held: 'sessionObjectHeld',
} as const satisfies Readonly<Record<SessionRefusal, string>>;

/** The code of the 404 for a session that was merged into one the person may open: its details are `{ mergedInto }`. */
export const SESSION_MERGED = 'session_merged';
/** The session such an answer names; null when it is another answer. */
export function readMergedInto({ code, details }: { code?: string | undefined; details?: unknown }): string | null {
  if (code !== SESSION_MERGED || typeof details !== 'object' || details === null) return null;
  const { mergedInto } = details as { mergedInto?: unknown };
  return typeof mergedInto === 'string' && mergedInto !== '' ? mergedInto : null;
}

const MERGED_MESSAGE = 'merge:';
/** What the ids of one merge's messages begin with. */
export const mergedMessagesOf = (mergeId: string): string => `${MERGED_MESSAGE}${mergeId}:`;
/** A merge copied this message in. Only such a message is ever taken out of a conversation again: when the merge is undone. */
export const isMergedMessageId = (id: unknown): boolean => typeof id === 'string' && id.startsWith(MERGED_MESSAGE);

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
