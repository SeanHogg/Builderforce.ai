/**
 * THE SESSIONS OF THE ONE WORLD, as a host supplies them (`WorldCapabilities.sessions`): every session of the person, where each
 * stands on the ground, the ways to enter one and to put one somewhere, and (`manage`) all that is done to a whole session. Where the
 * sessions nobody placed stand is the one placement rule's (`laySessions`), so a host hands on what that rule gave.
 */

import type { AreaGroundRefusal, FixedSite, SessionArea, SessionAreaRect, SessionMark } from '@builderforce/creation-canvas-contract';
import type { BoardCorner } from '../../stage/world/sessions/boardFit';
import type { SessionStand } from '../../stage/world/sessions/sessionGround';
import type { SessionManagement } from './sessionManagement';

export interface WorldSessionEntry {
    id: string;
    title: string;
    /** Nobody named it: `title` is only the host's word for that. */
    unnamed?: boolean;
    /** Its area with its colour; `auto` while nobody placed it. Off the ground, or no spot left: it is in the list only. */
    stand: SessionStand;
    objectCount: number;
    /** Its runs that wait for an answer. */
    needsYou: number;
    /** Agents work in it now. */
    running: boolean;
    /** The person may move and resize it. */
    canEdit: boolean;
    /** What of its board stands at its area's first corner, px. Absent or null: the board's own (0, 0). */
    corner?: BoardCorner;
    /** What stands on its board, drawn while the board itself is not on the ground: once it is, its objects are its own (`AgentWorldRow.object`). */
    marks?: readonly SessionMark[];
    /** Only this device has it yet, so it cannot be merged with one of the workspace's. */
    onDevice?: boolean;
}

/**
 * What came of placing a session. `overlap`: another one stands there; null is one this person is not in. `site`: what always stands
 * there, by its id (`fixedSites`) and by what it is, for the host's own words.
 */
export type SetAreaOutcome =
    | { ok: true }
    | { ok: false; reason: 'overlap'; by: { id: string; title: string } | null }
    | ({ ok: false } & AreaGroundRefusal)
    | { ok: false; reason: 'failed' };

export interface WorldSessions {
    /** Keep it between renders: a new list lays the ground out again. */
    list: readonly WorldSessionEntry[];
    /** The session the person is in; null at the level of the whole World. */
    entered: string | null;
    /** Ground under sessions this person is not in. It has no name. */
    taken: readonly SessionAreaRect[];
    /** What always stands on the ground as the workspace laid it out (`sitesAsLaid`). Keep it between renders. Absent: as it was designed. */
    sites?: readonly FixedSite[];
    enter(id: string): void;
    /** Null gives the session back to the placement rule. */
    setArea(id: string, area: SessionArea | null): Promise<SetAreaOutcome>;
    /** Starting, renaming, merging and deleting them. Absent: the host's sessions are only entered here. */
    manage?: SessionManagement;
}

/** A session that stands on the ground. */
export type StandingSession = WorldSessionEntry & { stand: Extract<SessionStand, { on: 'ground' }> };

export const standsOnGround = (session: WorldSessionEntry): session is StandingSession => session.stand.on === 'ground';

/** All the ground that is under a session, whether this person is in it or not. */
export const takenGround = (sessions: Pick<WorldSessions, 'list' | 'taken'> | undefined): SessionAreaRect[] =>
    (sessions ? [...sessions.list.filter(standsOnGround).map(({ stand }) => stand.area), ...sessions.taken] : []);

/** A session's colour. The hue is the person's choice; it marks (a dot, a line, the ground) and never carries text. */
export const sessionTone = (hue: number): string => `hsl(${hue}, 70%, 52%)`;
