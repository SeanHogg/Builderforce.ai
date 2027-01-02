/**
 * WHAT A HOST DOES TO A WHOLE SESSION FOR THE WORLD (`WorldSessions.manage`): start one, rename it, merge two, delete one, bring one
 * back, and open its chat. The World asks the questions and shows the outline (`sessionDesk.ts`, `SessionPanel.tsx`); the host writes.
 * None of these rejects: a host reports what went wrong itself and answers `ok: false`.
 */

import type { PlacedSessionArea, SessionContents, SessionMergeRequest, SessionRefusal } from '@builderforce/creation-canvas-contract';
import type { SessionDesk } from './sessionDesk';

export type SessionOutcome<Given = object> = ({ ok: true } & Given) | { ok: false; reason: SessionRefusal | 'failed' };

export interface SessionManagement {
    /** What is being done to a session now, one for all the Worlds of the page. Keep it for good. */
    desk: SessionDesk;
    /** Starts a session that stands here, and answers once it is in the list. */
    create(input: { title: string; area: PlacedSessionArea }): Promise<SessionOutcome<{ id: string }>>;
    rename(id: string, title: string): Promise<SessionOutcome>;
    /** What is in it; null when it could not be read. */
    contents(id: string): Promise<SessionContents | null>;
    /** `request.sourceSessionId` goes into `targetId`, which keeps its id. */
    merge(targetId: string, request: SessionMergeRequest): Promise<SessionOutcome<{ mergeId: string }>>;
    unmerge(targetId: string, mergeId: string): Promise<SessionOutcome>;
    remove(id: string): Promise<SessionOutcome>;
    restore(id: string): Promise<SessionOutcome>;
    /** Opens the session with its conversation, where the host keeps conversations. */
    openChat(id: string): void;
    /** Opens one of its objects. Absent: its objects are listed only. */
    openObject?(id: string, objectId: string): void;
}
