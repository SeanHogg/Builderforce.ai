/**
 * WHAT A PERSON DOES TO A WHOLE SESSION — merge it into another, delete it, and take either back.
 *
 * Each is one transaction in the store (`sessionWorkPorts.ts`): who may do it is read again inside it, with the sessions locked. Merging
 * asks for an editor of BOTH sessions, deleting and bringing back for the owner. None of them happens while an agent works in a session
 * it changes. What a merge adds is `sessionMergePlan.ts`. Afterwards this brings what is read from the rows up to date: the merged
 * board's snapshot and card face, and the cached lists; and it tells those who have the board open.
 */
import type { SessionMergeRequest } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { bumpAgentAssignmentsVersion } from '../agent/AgentAssignmentService';
import { removeAllSessionAgents } from '../canvas/agents/sessionAgentAssignments';
import { agentRefsOfTenant } from '../canvas/agents/seatedAgents';
import { pruneBoardHistory } from './boardHistoryCap';
import { writeBoardSnapshot } from './boardSnapshotWriter';
import type { Asker, MergeResult, RemovalResult, SessionRemovalStore, SessionWorkPorts, UnmergeResult, WorkedSession } from './sessionWorkPorts';
import { worldSessionsChanged } from './worldSessionsVersion';

/** How far the second board's objects move when the caller does not say: enough to see that they are others. */
const USUAL_SHIFT = { x: 120, y: 120 } as const;

export class SessionWork {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly ports: SessionWorkPorts,
    private readonly now: () => Date = () => new Date(),
  ) {}

  contents(session: { tenantId: number; id: string }): ReturnType<SessionRemovalStore['contents']> {
    return this.ports.removals.contents(session, this.now());
  }

  async merge(asker: Asker, targetSessionId: string, request: SessionMergeRequest): Promise<MergeResult & { mergeId: string }> {
    const mergeId = crypto.randomUUID();
    const refs = await agentRefsOfTenant(this.db, this.env, asker.tenantId);
    const result = await this.ports.merges.merge(asker, { ...request, shift: request.shift ?? USUAL_SHIFT, targetSessionId, mergeId, refs, now: this.now() });
    if (result.kind === 'merged') await this.boardChanged(result.session);
    return { ...result, mergeId };
  }

  async unmerge(asker: Asker, targetSessionId: string, mergeId: string): Promise<UnmergeResult> {
    const result = await this.ports.merges.unmerge(asker, { targetSessionId, mergeId, now: this.now() });
    if (result.kind === 'unmerged') await this.boardChanged(result.session);
    return result;
  }

  async remove(asker: Asker, sessionId: string): Promise<RemovalResult> {
    const result = await this.ports.removals.remove(asker, sessionId, this.now());
    if (result.kind === 'deleted') {
      await removeAllSessionAgents(this.db, result.session.tenantId, sessionId, this.env);
      await Promise.all([worldSessionsChanged(this.env, result.session.tenantId), this.ports.news.changed(result.session)]);
    }
    return result;
  }

  async restore(asker: Asker, sessionId: string): Promise<RemovalResult> {
    const result = await this.ports.removals.restore(asker, sessionId, this.now());
    if (result.kind === 'restored') await this.rowsChanged(result.session);
    return result;
  }

  private async rowsChanged(session: WorkedSession): Promise<void> {
    const { tenantId } = session;
    await Promise.all([bumpAgentAssignmentsVersion(this.env, tenantId), worldSessionsChanged(this.env, tenantId), this.ports.news.changed(session)]);
  }

  private async boardChanged(session: WorkedSession): Promise<void> {
    const { id, tenantId } = session;
    await writeBoardSnapshot(this.db, tenantId, id);
    await Promise.all([pruneBoardHistory(this.db, this.env, { tenantId, sessionId: id }), this.rowsChanged(session)]);
  }
}
