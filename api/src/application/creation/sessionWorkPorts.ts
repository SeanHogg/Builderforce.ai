/**
 * What merging, deleting and bringing back a session ask of storage and of those who have it open. The use case is `sessionWork.ts`;
 * the implementations are in `infrastructure/`, and `composition/sessionWorkFor.ts` puts them together.
 */
import type { PlacedSessionArea, SessionArea, SessionContents, SessionMergeRequest, SessionRefusal } from '@builderforce/creation-canvas-contract';
import type { AgentRefs } from '../canvas/agents/seatedAgents';

/** Who asks, in which workspace. */
export interface Asker { tenantId: number; userId: string }

export type NotDone =
  /** No such session, or the person may not do this to it. */
  | { kind: 'missing' }
  /** `sessionId`: the one of the two it is about. `blocking`: what stands on the ground, when the person may know it. */
  | { kind: 'refused'; refusal: SessionRefusal; sessionId?: string; blocking?: { id: string; title: string } | null }
  /** The two together would not be a board. */
  | { kind: 'invalid'; message: string };

/** A session after one of these. `tenantId`: where it is, which for a platform administrator can be another workspace. */
export interface WorkedSession { id: string; tenantId: number; title: string; revision: number }

export type MergeResult = NotDone | { kind: 'merged'; session: WorkedSession };
/** `worldArea`, `sourceArea`: where the two stand now; null is one the placement rule gives a spot. */
export type UnmergeResult = NotDone | { kind: 'unmerged'; session: WorkedSession; sourceSessionId: string; worldArea: SessionArea | null; sourceArea: SessionArea | null };
export type RemovalResult = NotDone | { kind: 'deleted' | 'restored'; session: WorkedSession; worldArea: SessionArea | null };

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
   * Only the board's last change can be taken back. What was said in the merged session since then stays in it. Each goes back to where
   * it stood, or to the nearest free ground when something stands there by now.
   */
  unmerge(asker: Asker, command: { targetSessionId: string; mergeId: string; now: Date }): Promise<UnmergeResult>;
}

/** Storage of what is in a session, its deletion and its return: `infrastructure/repositories/SessionRemovalRepository.ts`. */
export interface SessionRemovalStore {
  /** Without the two permissions, which are the asker's. */
  contents(session: { tenantId: number; id: string }, now: Date): Promise<Omit<SessionContents, 'canEdit' | 'canDelete'> | null>;
  /** Soft: the rows stay, and the event holds the agents that leave with it. */
  remove(asker: Asker, sessionId: string, now: Date): Promise<RemovalResult>;
  /** As it was: its agents too, and its place, or the nearest free ground when something stands there by now. */
  restore(asker: Asker, sessionId: string, now: Date): Promise<RemovalResult>;
}

/** Who hears that a session changed: `infrastructure/relay/sessionNews.ts`. */
export interface SessionNews {
  /** Everyone who has the board open reads it again, and what lists boards for others is out of date. Does not reject. */
  changed(session: WorkedSession): Promise<void>;
}

export interface SessionWorkPorts {
  merges: SessionMergeStore;
  removals: SessionRemovalStore;
  news: SessionNews;
}

/** A session's stamp: it changes with the board and with everything else that is written to the session. */
export const sessionStamp = ({ canvasRevision, updatedAt }: { canvasRevision: number; updatedAt: Date }): string => `${canvasRevision}.${updatedAt.getTime()}`;
