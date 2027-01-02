/**
 * What merging, deleting and bringing back a session share: a session opened for a change inside a transaction, whether an agent
 * works in it, and its rows of `agent_assignments`.
 */
import { eq } from 'drizzle-orm';
import { AgentAssignmentService, type AgentAssignment } from '../../application/agent/AgentAssignmentService';
import { SESSION_ROLE_RANK, resolveSessionAccess, type SessionAccess, type SessionRole } from '../../application/creation/sessionAccess';
import type { Asker, WorkedSession } from '../../application/creation/sessionWorkPorts';
import type { Db, Tx } from '../database/connection';
import { agentAssignments, creationSessions } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { agentRunning } from './sessionGroundSql';

export type SessionRow = SessionAccess['session'];

/** The application's readers take a `Db`; a transaction has the same query builder. */
export const asDb = (tx: Tx): Db => tx as unknown as Db;

/** Rows of one statement: under the number of values one may carry. */
const CHUNK = 500;

export async function inChunks<T>(rows: readonly T[], write: (chunk: T[]) => PromiseLike<unknown>): Promise<void> {
  for (let from = 0; from < rows.length; from += CHUNK) await write(rows.slice(from, from + CHUNK));
}

/** The session, locked, when the person may do this to it NOW: the role is never read from a cache. */
export async function openSession(tx: Tx, { tenantId, userId }: Asker, sessionId: string, minimum: SessionRole): Promise<SessionRow | null> {
  const access = await resolveSessionAccess(asDb(tx), sessionId, tenantId, userId, undefined, { fresh: true, lockBoard: true });
  return access && SESSION_ROLE_RANK[access.role as SessionRole] >= SESSION_ROLE_RANK[minimum] ? access.session : null;
}

export async function hasAgentRunning(tx: Tx, { id, tenantId }: Pick<SessionRow, 'id' | 'tenantId'>, now: Date): Promise<boolean> {
  const [row] = await tx.select({ running: agentRunning(now) }).from(creationSessions)
    .where(scopedToTenant(creationSessions, tenantId, eq(creationSessions.id, id))).limit(1);
  return row?.running === true;
}

export const workedSession = ({ id, tenantId }: SessionRow, title: string, revision: number): WorkedSession => ({ id, tenantId, title, revision });

/** The session's agents as stored. */
export const agentRowsOf = (tx: Tx, { id, tenantId }: Pick<SessionRow, 'id' | 'tenantId'>): Promise<AgentAssignment[]> =>
  new AgentAssignmentService(asDb(tx)).listFresh(tenantId, 'canvas', id);

/** An agent's row in `session`, as another row or an event held it. Whoever said what it may do stays its authority. */
export function agentRowIn({ id, tenantId }: Pick<SessionRow, 'id' | 'tenantId'>, from: AgentAssignment, access: unknown, now: Date): typeof agentAssignments.$inferInsert {
  return {
    tenantId, scope: 'canvas', scopeId: id,
    agentKind: from.agentKind, agentRef: from.agentRef, executionScope: from.executionScope, role: from.role,
    name: from.name, governance: from.governance, addedBy: from.addedBy,
    taskTemplate: from.session?.taskTemplate ?? null, model: from.session?.model ?? null, access,
    updatedAt: now,
  };
}
