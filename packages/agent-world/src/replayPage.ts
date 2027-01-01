/**
 * The replay of real activity on the wire: what one page of `GET …/world-replay` holds, and how its events spell who acted
 * and where. Shared by the API that writes a page and the web that folds it, so neither restates the other's ids.
 *
 * A page is Protocol v1 events, and like every protocol event they carry names, kinds, ids, paths and statuses only: never a
 * file's contents, a message's text or a tool's arguments. Pure: types and id spellings, and no import that runs anything but
 * the protocol (the API compiles this module on its own, `@builderforce/agent-world/replay-page`).
 */
import type { ProtocolEvent } from "./protocol.js";

export { PROTOCOL_VERSION, type ProtocolBody, type ProtocolEvent } from "./protocol.js";

/** Where replayed activity comes from. */
export type WorldReplaySourceId = "runs" | "tools" | "tasks" | "sessions" | "meetings" | "commits";

/** What one source could say about the range. */
export interface WorldReplaySource {
  id: WorldReplaySourceId;
  /** Whether this viewer may read the source here. A closed one contributes nothing. */
  open: boolean;
  /** Where its full detail begins (ms): before it only daily summaries are left. Null: nothing it recorded was ever reduced. */
  detailFrom: number | null;
  /** Where the file paths of its calls begin (ms), when they are kept for a shorter time than the calls. */
  pathsFrom: number | null;
  /** More activity was going on than one read follows, so some of it is missing. */
  partial?: true;
}

/** A day past full detail: how often an agent called a tool, and between which times. */
export interface WorldReplayDay {
  /** `YYYY-MM-DD`, UTC. */
  day: string;
  source: WorldReplaySourceId;
  agentId: string;
  name: string;
  tool: string;
  calls: number;
  firstAt: number;
  lastAt: number;
}

export interface WorldReplayPage {
  from: number;
  to: number;
  /** Every event before this time (ms) has been returned, by this page and those before it. */
  through: number;
  /** Whether the next page can be read at once. False at the end of the range, or at the present. */
  more: boolean;
  /** Where the next page begins. Also given when `more` is false, so a range that reaches the present can be read on later. */
  cursor: string;
  /** In order. Each event's `seq` increases within its `stream`, and is the same on every read. */
  events: ProtocolEvent[];
  sources: WorldReplaySource[];
  /** Summaries of the days before full detail begins. On the first page only. */
  days: WorldReplayDay[];
}

/** A person's id in the World: the one their presence figure has. */
export const worldPersonId = (userId: string): string => `person:${userId}`;
/** An agent host's id in the World. */
export const worldHostId = (hostId: number | string): string => `host:${hostId}`;
/** Somebody known only from a connected provider (a commit's author with no account here). */
export const worldContributorId = (contributorId: number): string => `contributor:${contributorId}`;

const MEETING = "meeting:";
const SESSION = "session:";
/** A meeting as a place. No room has this id by itself: a binding says which room it is (`boundPlace`). */
export const worldMeetingPlace = (meetingId: string): string => `${MEETING}${meetingId}`;
/** A board as a place, likewise resolved by a binding. */
export const worldSessionPlace = (sessionId: string): string => `${SESSION}${sessionId}`;
/** A card on a board: the web stage's own id for it (`objectPlaceId`). */
export const worldObjectPlace = (objectId: string): string => `object:${objectId}`;

/** The meeting or board a place names, or undefined for any other place or file. */
export function replayPlaceRef(place: string): { kind: "meeting" | "session"; refId: string } | undefined {
  if (place.startsWith(MEETING)) return { kind: "meeting", refId: place.slice(MEETING.length) };
  if (place.startsWith(SESSION)) return { kind: "session", refId: place.slice(SESSION.length) };
  return undefined;
}
