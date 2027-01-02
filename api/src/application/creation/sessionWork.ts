/**
 * WHAT A PERSON DOES TO A WHOLE SESSION — merge it into another, delete it, archive it, and take any of these back.
 *
 * Each is one transaction in the store (`sessionWorkPorts.ts`): who may do it is read again inside it, with the sessions locked. Merging
 * asks for an editor of BOTH sessions, archiving for an editor, deleting and bringing back for the owner. No session is merged or
 * deleted while an agent works in it. A merge adds nobody to the session that stays (`leftOut` says who will not see it), and asks for
 * room in the workspace's storage; a deleted session that comes back asks for room in the plan. What a merge adds is `sessionMergePlan.ts`.
 *
 * Afterwards this brings what is read from the rows up to date, once per request: the merged board's snapshot and card face, the cached
 * lists, and what devices pull; and it tells those who have a board open. What was done is done: a step of these that fails is
 * reported, and the answer is the same.
 */
import { leftOutOfMerge, type SessionMergeRequest, type SessionPerson } from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { bumpAgentAssignmentsVersion } from '../agent/AgentAssignmentService';
import { removeAllSessionAgents } from '../canvas/agents/sessionAgentAssignments';
import { agentRefsOfTenant } from '../canvas/agents/seatedAgents';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { mapWithConcurrency } from '../runtime/boundedPool';
import { assertTenantStorageAvailable } from '../storage/tenantStorageCap';
import { pruneBoardHistory } from './boardHistoryCap';
import { writeBoardSnapshot } from './boardSnapshotWriter';
import { resolveSessionAccess } from './sessionAccess';
import { sessionArchiveChanged } from './sessionArchive';
import { creationSessionQuota } from './sessionQuota';
import type { ArchiveResult, Asker, MergeResult, RemovalResult, SessionRemovalStore, SessionWorkPorts, UnmergeResult, WorkedSession } from './sessionWorkPorts';
import { worldSessionsChanged } from './worldSessionsVersion';

/** How far the second board's objects move when the caller does not say: enough to see that they are others. */
const USUAL_SHIFT = { x: 120, y: 120 } as const;

/** What became of a merge, with the name that takes it back. */
type NamedMerge = MergeResult & { mergeId: string };

/** What follows a change, by name. */
type Steps = Readonly<Record<string, () => Promise<unknown>>>;

/** Sessions of one workspace. */
type Sessions = readonly [WorkedSession, ...WorkedSession[]];

interface Changed { kind: 'archived' | 'unarchived' | 'deleted' | 'restored'; session: WorkedSession }

/** What may be done to each of several sessions. */
export interface SessionChanges {
  setArchived(sessionId: string, archived: boolean): Promise<ArchiveResult>;
  remove(sessionId: string): Promise<RemovalResult>;
  restore(sessionId: string): Promise<RemovalResult>;
}

/** Rooms told at a time. */
const NEWS_AT_ONCE = 10;

/** The change that was made, if one was. */
function changedBy(result: RemovalResult | ArchiveResult): Changed[] {
  switch (result.kind) {
    case 'archived': case 'unarchived': case 'deleted': case 'restored':
      return [{ kind: result.kind, session: result.session }];
    default:
      return [];
  }
}

/** Those with the same change in the same workspace, together. */
function alike(changes: readonly Changed[]): Iterable<{ kind: Changed['kind']; sessions: [WorkedSession, ...WorkedSession[]] }> {
  const groups = new Map<string, { kind: Changed['kind']; sessions: [WorkedSession, ...WorkedSession[]] }>();
  for (const { kind, session } of changes) {
    const key = `${kind}:${session.tenantId}`, group = groups.get(key);
    if (group) group.sessions.push(session);
    else groups.set(key, { kind, sessions: [session] });
  }
  return groups.values();
}

export class SessionWork {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly ports: SessionWorkPorts,
    private readonly now: () => Date = () => new Date(),
  ) {}

  contents(session: Parameters<SessionRemovalStore['contents']>[0]): ReturnType<SessionRemovalStore['contents']> {
    return this.ports.removals.contents(session, this.now());
  }

  /** Throws a `PlanLimitError` when the workspace is at its storage allowance. */
  merge(asker: Asker, targetSessionId: string, request: SessionMergeRequest): Promise<NamedMerge> {
    return this.mergeSeveral(asker, targetSessionId, (merge) => merge(request));
  }

  /**
   * For several merges into one session: `act` is given `merge`, to be called one after the other. What follows them comes once, after
   * the last, for every session that was merged by then, also when `act` fails.
   */
  async mergeSeveral<T>(asker: Asker, targetSessionId: string, act: (merge: (request: SessionMergeRequest) => Promise<NamedMerge>) => Promise<T>): Promise<T> {
    const tenantId = await this.tenantOf(asker, targetSessionId);
    const done: { session: WorkedSession; source: WorkedSession }[] = [];
    try {
      return await act(async (request) => {
        const result = await this.mergeOne(asker, tenantId, targetSessionId, request);
        if (result.kind === 'merged') done.push(result);
        return result;
      });
    } finally {
      const last = done.at(-1);
      if (last) await this.boardChanged(last.session, ...done.map(({ source }) => source));
    }
  }

  /** The workspace the session is in: its storage, agents and people count. The asker's own when they may not open it, which the store then refuses. */
  private async tenantOf(asker: Asker, sessionId: string): Promise<number> {
    const access = await resolveSessionAccess(this.db, sessionId, asker.tenantId, asker.userId, this.env);
    return access?.session.tenantId ?? asker.tenantId;
  }

  private async mergeOne(asker: Asker, tenantId: number, targetSessionId: string, request: SessionMergeRequest): Promise<NamedMerge> {
    await assertTenantStorageAvailable(this.db, tenantId, { env: this.env });
    const mergeId = crypto.randomUUID();
    const refs = await agentRefsOfTenant(this.db, this.env, tenantId);
    const result = await this.ports.merges.merge(asker, { ...request, shift: request.shift ?? USUAL_SHIFT, targetSessionId, mergeId, refs, now: this.now() });
    return { ...result, mergeId };
  }

  async unmerge(asker: Asker, targetSessionId: string, mergeId: string): Promise<UnmergeResult> {
    const result = await this.ports.merges.unmerge(asker, { targetSessionId, mergeId, now: this.now() });
    if (result.kind === 'unmerged') await this.boardChanged(result.session, result.source);
    return result;
  }

  /** Who of the sessions that would go is not in the one that stays. Of a session the person may not merge, nothing is told. */
  async leftOut(asker: Asker, targetSessionId: string, sourceSessionIds: readonly string[]): Promise<SessionPerson[]> {
    const people = await this.ports.removals.peopleOf(await this.tenantOf(asker, targetSessionId), [targetSessionId, ...sourceSessionIds], asker.userId);
    const target = people.get(targetSessionId);
    return target ? leftOutOfMerge(target, sourceSessionIds.map((id) => people.get(id) ?? [])) : [];
  }

  setArchived(asker: Asker, sessionId: string, archived: boolean): Promise<ArchiveResult> {
    return this.changeSeveral(asker, (change) => change.setArchived(sessionId, archived));
  }

  remove(asker: Asker, sessionId: string): Promise<RemovalResult> {
    return this.changeSeveral(asker, (change) => change.remove(sessionId));
  }

  restore(asker: Asker, sessionId: string): Promise<RemovalResult> {
    return this.changeSeveral(asker, (change) => change.restore(sessionId));
  }

  /** For several sessions changed by one request. What follows comes once, after the last, for every session changed by then, also when `act` fails. */
  async changeSeveral<T>(asker: Asker, act: (change: SessionChanges) => Promise<T>): Promise<T> {
    const { removals } = this.ports, done: Changed[] = [];
    const noted = <R extends RemovalResult | ArchiveResult>(result: R): R => {
      done.push(...changedBy(result));
      return result;
    };
    try {
      return await act({
        setArchived: async (id, archived) => noted(await removals.setArchived(asker, id, archived, this.now())),
        remove: async (id) => noted(await removals.remove(asker, id, this.now())),
        // A deleted session takes no room in the plan, so one that comes back is asked what a new one is.
        restore: async (id) => noted(await removals.restore(asker, id, this.now(), (db, tenantId) => creationSessionQuota(db, this.env, { ...asker, tenantId }))),
      });
    } finally {
      for (const { kind, sessions } of alike(done)) await this.follow(sessions, this.stepsAfter(kind, asker, sessions));
    }
  }

  private stepsAfter(kind: Changed['kind'], asker: Asker, sessions: Sessions): Steps {
    const { tenantId } = sessions[0];
    // A device pulls a session alike in and out of the archive.
    if (kind === 'archived' || kind === 'unarchived') return { archive: () => sessionArchiveChanged(this.db, this.env, asker, sessions, kind === 'archived') };
    if (kind === 'restored') return { ...this.listSteps(tenantId), ...this.deviceStep(sessions) };
    return {
      agents: () => removeAllSessionAgents(this.db, tenantId, sessions.map(({ id }) => id), this.env),
      world: () => worldSessionsChanged(this.env, tenantId),
      ...this.deviceStep(sessions),
    };
  }

  private listSteps(tenantId: number): Steps {
    return { agents: () => bumpAgentAssignmentsVersion(this.env, tenantId), world: () => worldSessionsChanged(this.env, tenantId) };
  }

  private deviceStep(sessions: Sessions): Steps {
    return { devices: () => this.ports.devices.boardsChanged(sessions[0].tenantId, sessions.map(({ id }) => id)) };
  }

  private boardChanged(board: WorkedSession, ...others: readonly WorkedSession[]): Promise<void> {
    const { id: sessionId, tenantId } = board;
    const written = Promise.resolve().then(() => writeBoardSnapshot(this.db, tenantId, sessionId));
    return this.follow([board, ...others], {
      ...this.listSteps(tenantId),
      ...this.deviceStep([board, ...others]),
      // The World's list tells what stands on the board as the snapshot leaves it, so it is read again after that.
      world: async () => {
        await Promise.allSettled([written]);
        await worldSessionsChanged(this.env, tenantId);
      },
      snapshot: async () => {
        await written;
        await pruneBoardHistory(this.db, this.env, { tenantId, sessionId });
      },
    });
  }

  /** What follows a change that is stored, for the sessions of one workspace it changed. Each step is tried, and none of them rejects. */
  private async follow(changed: Sessions, steps: Steps): Promise<void> {
    const { tenantId } = changed[0], sessionIds = changed.map(({ id }) => id);
    const attempt = async (operation: string, step: () => Promise<unknown>) => {
      try {
        await step();
      } catch (error) {
        reportCaughtError(error, { source: 'application/creation/sessionWork.ts', operation, context: { tenantId, sessionIds } });
      }
    };
    await Promise.all([
      ...Object.entries(steps).map(([operation, step]) => attempt(operation, step)),
      attempt('lists', () => this.ports.news.listsChanged(tenantId)),
    ]);
    // Whoever has it open reads again, so everything above is in place first.
    await mapWithConcurrency(changed, NEWS_AT_ONCE, (session) => attempt('news', () => this.ports.news.changed(session)));
  }
}
