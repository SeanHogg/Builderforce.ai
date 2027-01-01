/**
 * THE SESSIONS OF THE ONE WORLD, as a host supplies them (`WorldCapabilities.sessions`): every session of the person, where each
 * stands on the ground, and the two things a person does with them from outside: enter one, and put one somewhere. Where the
 * sessions nobody placed stand is the one placement rule's (`laySessions`), so a host hands on what that rule gave.
 */

import type { SessionArea, SessionAreaRect } from '@builderforce/creation-canvas-contract';
import type { SessionStand } from '../../stage/world/sessions/sessionGround';

export interface WorldSessionEntry {
    id: string;
    title: string;
    /** Its area with its colour; `auto` while nobody placed it. Off the ground, or no spot left: it is in the list only. */
    stand: SessionStand;
    objectCount: number;
    /** Its runs that wait for an answer. */
    needsYou: number;
    /** Agents work in it now. */
    running: boolean;
    /** The person may move and resize it. */
    canEdit: boolean;
}

/** What came of placing a session. `overlap`: another one stands there; null is one this person is not in. */
export type SetAreaOutcome =
    | { ok: true }
    | { ok: false; reason: 'overlap'; by: { id: string; title: string } | null }
    | { ok: false; reason: 'failed' };

export interface WorldSessions {
    /** Keep it between renders: a new list lays the ground out again. */
    list: readonly WorldSessionEntry[];
    /** The session the person is in; null at the level of the whole World. */
    entered: string | null;
    /** Ground under sessions this person is not in. It has no name. */
    taken: readonly SessionAreaRect[];
    enter(id: string): void;
    /** Null gives the session back to the placement rule. */
    setArea(id: string, area: SessionArea | null): Promise<SetAreaOutcome>;
}

/** A session that stands on the ground. */
export type StandingSession = WorldSessionEntry & { stand: Extract<SessionStand, { on: 'ground' }> };

export const standsOnGround = (session: WorldSessionEntry): session is StandingSession => session.stand.on === 'ground';

/** A session's colour. The hue is the person's choice; it marks (a dot, a line, the ground) and never carries text. */
export const sessionTone = (hue: number): string => `hsl(${hue}, 70%, 52%)`;
