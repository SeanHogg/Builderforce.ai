/**
 * WHAT A HOST DOES TO A WHOLE SESSION FOR THE WORLD (`WorldSessions.manage`): start one, rename it, merge two, archive or delete
 * one, bring one back, and open its chat. The World asks the questions and shows the outline (`sessionDesk.ts`, `SessionPanel.tsx`); the host writes.
 * None of these rejects: a host reports what went wrong itself and answers `ok: false`.
 */

import type { PlacedSessionArea, SessionContents, SessionMergeRequest, SessionRefusal } from '@builderforce/creation-canvas-contract';
import type { SessionDesk } from './sessionDesk';
import type { SetAreaOutcome } from './worldSessions';

/** Why a session stays as it is. `unsent`: changes made on this device have not reached the workspace, which would work without them. `planLimit`: the workspace's plan has no room for it. */
export type SessionFailure = SessionRefusal | 'unsent' | 'planLimit' | 'failed';

/** Refused ground says what is there, as a placement does (`SetAreaOutcome`). */
export type SessionOutcome<Given = object> = ({ ok: true } & Given) | { ok: false; reason: SessionFailure } | Extract<SetAreaOutcome, { ok: false }>;

export interface SessionManagement {
    /** What is being done to a session now, one for all the Worlds of the page. Keep it for good, one for each person in a workspace. */
    desk: SessionDesk;
    /** Starts a session that stands here, and answers once it is in the list. */
    create(input: { title: string; area: PlacedSessionArea }): Promise<SessionOutcome<{ id: string }>>;
    /** null: back to no name, as before it got its first one. */
    rename(id: string, title: string | null): Promise<SessionOutcome>;
    /** What is in it; null when it could not be read. */
    contents(id: string): Promise<SessionContents | null>;
    /** `request.sourceSessionId` goes into `targetId`, which keeps its id. */
    merge(targetId: string, request: SessionMergeRequest): Promise<SessionOutcome<{ mergeId: string }>>;
    unmerge(targetId: string, mergeId: string): Promise<SessionOutcome>;
    /**
     * Out of the World and into the library's archive, and back again: it comes back to where it stood, or to the nearest free
     * ground. Bringing back one that somebody brought back already is done (`ok`), and so it is for a deleted one.
     */
    archive(id: string): Promise<SessionOutcome>;
    unarchive(id: string): Promise<SessionOutcome>;
    remove(id: string): Promise<SessionOutcome>;
    restore(id: string): Promise<SessionOutcome>;
    /** Opens the session with its conversation, where the host keeps conversations. */
    openChat(id: string): void;
    /** Opens one of its objects. Absent: its objects are listed only. */
    openObject?(id: string, objectId: string): void;
}
