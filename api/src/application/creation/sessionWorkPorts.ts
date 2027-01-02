/**
 * What merging, deleting and bringing back a session ask of storage and of those who have it open. The use case is `sessionWork.ts`;
 * the implementations are in `infrastructure/`, and `composition/sessionWorkFor.ts` puts them together.
 */
import type {
  AreaGroundRefusal, PlacedSessionArea, SessionArea, SessionContents, SessionMergeRequest, SessionPerson, SessionRefusal,
} from '@builderforce/creation-canvas-contract';
import type { CreationSessionQuota } from '../../domain/tenant/creationSessionQuota';
import type { Db } from '../../infrastructure/database/connection';
import type { AgentRefs } from '../canvas/agents/seatedAgents';
import type { ResourceReader } from './resourceAccess';

/** Who asks, in which workspace. */
export interface Asker { tenantId: number; userId: string }

export type NotDone =
  /** No such session, or the person may not do this to it. */
  | { kind: 'missing' }
  /** `sessionId`: the one of the two it is about. `blocking`: what stands on the ground, when the person may know it. `ground`: why nobody may stand there. */
  | { kind: 'refused'; refusal: SessionRefusal; sessionId?: string; blocking?: { id: string; title: string } | null; ground?: AreaGroundRefusal }
  /** The plan has no room for one more session. */
  | { kind: 'quota'; quota: CreationSessionQuota }
  /** The two together would not be a board. */
  | { kind: 'invalid'; message: string };

/** A session after one of these. `tenantId`: where it is, which for a platform administrator can be another workspace. */
export interface WorkedSession { id: string; tenantId: number; title: string; revision: number }

/** `source`: the one that went, or came back. */
export type MergeResult = NotDone | { kind: 'merged'; session: WorkedSession; source: WorkedSession };
/** `worldArea`, `sourceArea`: where the two stand now; null is one the placement rule gives a spot. */
export type UnmergeResult = NotDone | {
  kind: 'unmerged'; session: WorkedSession; sourceSessionId: string; source: WorkedSession; worldArea: SessionArea | null; sourceArea: SessionArea | null;
};
export type RemovalResult = NotDone | { kind: 'deleted' | 'restored'; session: WorkedSession; worldArea: SessionArea | null };
/** `already`: it was there. */
export type ArchiveResult = NotDone | { kind: 'archived' | 'unarchived' | 'already'; session: WorkedSession };

export interface MergeCommand extends Omit<SessionMergeRequest, 'area' | 'shift'> {
  targetSessionId: string;
  area?: PlacedSessionArea;
  shift: { x: number; y: number };
  /** Names the merge: its messages carry it, and an undo asks for it. */
  mergeId: string;
  refs: AgentRefs;
  now: Date;
}

/** Storage of a merge. The Drizzle implementation is `infrastructure/repositories/SessionMergeRepository.ts`. */
export interface SessionMergeStore {
  /** All of it or nothing. Two merges, a merge and a placement, or a merge and a town that is moved never both take the same ground. */
  merge(asker: Asker, command: MergeCommand): Promise<MergeResult>;
  /**
   * Only the board's last change can be taken back; a merge that was itself taken back is no change, so several are taken back one by one.
   * What was said in the merged session since then stays in it. Each goes back to where it stood, or to the nearest free ground when
   * something stands there by now.
   */
  unmerge(asker: Asker, command: { targetSessionId: string; mergeId: string; now: Date }): Promise<UnmergeResult>;
}

/** Storage of what is in a session, its deletion and its return: `infrastructure/repositories/SessionRemovalRepository.ts`. */
export interface SessionRemovalStore {
  /** As this reader may see it (`unreadableObjects`). Without the two permissions, which are the asker's. */
  contents(session: ResourceReader & { id: string }, now: Date): Promise<Omit<SessionContents, 'canEdit' | 'canDelete'> | null>;
  /** Soft: the rows stay, and the event holds the agents that leave with it. */
  remove(asker: Asker, sessionId: string, now: Date): Promise<RemovalResult>;
  /**
   * As it was: its agents too, and its place, or the nearest free ground when something stands there by now. `quotaOf` reads the plan's
   * room of the session's workspace, in the same transaction: a deleted session does not take any, and one that comes back does.
   */
  restore(asker: Asker, sessionId: string, now: Date, quotaOf?: (db: Db, tenantId: number) => Promise<CreationSessionQuota>): Promise<RemovalResult>;
  /** Into the library's archive, or out of it, for an editor. One that comes back stands where it stood, as after `restore`. */
  setArchived(asker: Asker, sessionId: string, archived: boolean, now: Date): Promise<ArchiveResult>;
  /** Who is in each of these sessions of the workspace, in one read: those that `editor` may not change are left out. */
  peopleOf(tenantId: number, sessionIds: readonly string[], editor: string): Promise<ReadonlyMap<string, SessionPerson[]>>;
}

/** Who hears that a session changed: `infrastructure/relay/sessionNews.ts`. */
export interface SessionNews {
  /** Everyone who has the board open reads it again. Does not reject. */
  changed(session: WorkedSession): Promise<void>;
  /** What lists the workspace's boards for others is out of date. Does not reject. */
  listsChanged(tenantId: number): Promise<void>;
}

/** What the devices of a workspace pull: `sync/canvasSyncProjection.ts`. */
export interface SessionDevices {
  /** Brings what they pull of these sessions in line with the rows. */
  boardsChanged(tenantId: number, sessionIds: readonly string[]): Promise<void>;
}

export interface SessionWorkPorts {
  merges: SessionMergeStore;
  removals: SessionRemovalStore;
  news: SessionNews;
  devices: SessionDevices;
}

/** A session's stamp: it changes with the board and with everything else that is written to the session. */
export const sessionStamp = ({ canvasRevision, updatedAt }: { canvasRevision: number; updatedAt: Date }): string => `${canvasRevision}.${updatedAt.getTime()}`;
