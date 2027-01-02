/**
 * WHAT A PERSON DOES TO A WHOLE SESSION — merge it into another, delete it, and take either back.
 *
 * Each is one transaction in the store: who may do it is read again inside it, with the sessions locked. Merging asks for an editor
 * of BOTH sessions, deleting and bringing back for the owner. None of them happens while an agent works in a session it changes.
 * What a merge adds is `sessionMergePlan.ts`. Afterwards this brings what is read from the rows up to date: the merged board's
 * snapshot and card face, and the cached lists.
 */
import type { PlacedSessionArea, SessionArea, SessionContents, SessionMergeRequest, SessionRefusal } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { createSessionMergeStore } from '../../infrastructure/repositories/SessionMergeRepository';
import { createSessionRemovalStore } from '../../infrastructure/repositories/SessionRemovalRepository';
import { bumpAgentAssignmentsVersion } from '../agent/AgentAssignmentService';
import { removeAllSessionAgents } from '../canvas/agents/sessionAgentAssignments';
import { agentRefsOfTenant, type AgentRefs } from '../canvas/agents/seatedAgents';
import { pruneBoardHistory } from './boardHistoryCap';
import { writeBoardSnapshot } from './boardSnapshotWriter';
import { worldSessionsChanged } from './worldSessionsVersion';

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

/** Storage of what is in a session, its deletion and its return. */
export interface SessionRemovalStore {
  /** Without the two permissions, which are the asker's. */
  contents(session: { tenantId: number; id: string }, now: Date): Promise<Omit<SessionContents, 'canEdit' | 'canDelete'> | null>;
  /** Soft: the rows stay, and the event holds the agents that leave with it. */
  remove(asker: Asker, sessionId: string, now: Date): Promise<RemovalResult>;
  /** As it was: its agents too, and its place, or the nearest free ground when something stands there by now. */
  restore(asker: Asker, sessionId: string, now: Date): Promise<RemovalResult>;
}

/** A session's stamp: it changes with the board and with everything else that is written to the session. */
export const sessionStamp = ({ canvasRevision, updatedAt }: { canvasRevision: number; updatedAt: Date }): string => `${canvasRevision}.${updatedAt.getTime()}`;

/** How far the second board's objects move when the caller does not say: enough to see that they are others. */
const USUAL_SHIFT = { x: 120, y: 120 } as const;

export class SessionWork {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly stores: { merges: SessionMergeStore; removals: SessionRemovalStore } = { merges: createSessionMergeStore(db), removals: createSessionRemovalStore(db) },
    private readonly now: () => Date = () => new Date(),
  ) {}

  contents(session: { tenantId: number; id: string }): ReturnType<SessionRemovalStore['contents']> {
    return this.stores.removals.contents(session, this.now());
  }

  async merge(asker: Asker, targetSessionId: string, request: SessionMergeRequest): Promise<MergeResult & { mergeId: string }> {
    const mergeId = crypto.randomUUID();
    const refs = await agentRefsOfTenant(this.db, this.env, asker.tenantId);
    const result = await this.stores.merges.merge(asker, { ...request, shift: request.shift ?? USUAL_SHIFT, targetSessionId, mergeId, refs, now: this.now() });
    if (result.kind === 'merged') await this.boardChanged(result.session);
    return { ...result, mergeId };
  }

  async unmerge(asker: Asker, targetSessionId: string, mergeId: string): Promise<UnmergeResult> {
    const result = await this.stores.merges.unmerge(asker, { targetSessionId, mergeId, now: this.now() });
    if (result.kind === 'unmerged') await this.boardChanged(result.session);
    return result;
  }

  async remove(asker: Asker, sessionId: string): Promise<RemovalResult> {
    const result = await this.stores.removals.remove(asker, sessionId, this.now());
    if (result.kind === 'deleted') {
      await removeAllSessionAgents(this.db, result.session.tenantId, sessionId, this.env);
      await worldSessionsChanged(this.env, result.session.tenantId);
    }
    return result;
  }

  async restore(asker: Asker, sessionId: string): Promise<RemovalResult> {
    const result = await this.stores.removals.restore(asker, sessionId, this.now());
    if (result.kind === 'restored') await this.rowsChanged(result.session.tenantId);
    return result;
  }

  private async rowsChanged(tenantId: number): Promise<void> {
    await Promise.all([bumpAgentAssignmentsVersion(this.env, tenantId), worldSessionsChanged(this.env, tenantId)]);
  }

  private async boardChanged({ id, tenantId }: WorkedSession): Promise<void> {
    await writeBoardSnapshot(this.db, tenantId, id);
    await Promise.all([pruneBoardHistory(this.db, this.env, { tenantId, sessionId: id }), this.rowsChanged(tenantId)]);
  }
}
