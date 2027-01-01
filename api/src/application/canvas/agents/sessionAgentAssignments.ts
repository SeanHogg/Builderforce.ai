/**
 * THE AGENTS OF A SESSION — save, list, remove and look up the `canvas` rows of `agent_assignments`.
 *
 * One use case over `AgentAssignmentService` (the one owner of that table): it adds what a session row means — which agents may
 * be named, that an agent holds one assignment per session, and how the stored access is read. The caller has already proved
 * the board role; nothing here checks who is asking.
 */
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { ConflictError, ValidationError } from '../../../domain/shared/errors';
import { AgentAssignmentService, type AgentAssignment } from '../../agent/AgentAssignmentService';
import {
  DEFAULT_SESSION_AGENT_ACCESS,
  parseSessionAgentAccess,
  type AcceptanceCriterion,
  type SessionAgentAccess,
} from './sessionAgentAccess';
import { isSessionAgentRef, type SessionAgentKind } from './sessionAgentIdentity';

/** One agent of a session, as the panel reads it. `access: null` means the stored access is unreadable and the agent may do nothing until it is saved again. */
export interface SessionAgentView {
  id: string;
  agentKind: string;
  agentRef: string;
  name: string | null;
  instructions: string;
  model: string | null;
  access: Omit<SessionAgentAccess, 'acceptance'> | null;
  acceptance: AcceptanceCriterion[];
  savedBy: string | null;
  updatedAt: string;
}

/** A save. A field left out keeps what is stored (or the default, for a new assignment). */
export interface SaveSessionAgentInput {
  agentKind: SessionAgentKind;
  agentRef: string;
  name?: string | null;
  instructions?: string;
  model?: string | null;
  access?: Omit<SessionAgentAccess, 'acceptance'>;
  acceptance?: AcceptanceCriterion[];
  savedBy: string;
}

/** The session whose agents are read or written. */
export interface SessionOfTenant {
  tenantId: number;
  sessionId: string;
}

/** A session id as `scope_id` stores it: `scope_id` is text, so one spelling or a lookup misses the row. */
const scopeOf = (sessionId: string): string => sessionId.trim().toLowerCase();

export function toSessionAgentView(row: AgentAssignment): SessionAgentView {
  const access = parseSessionAgentAccess(row.session?.access);
  return {
    id: row.id,
    agentKind: row.agentKind,
    agentRef: row.agentRef,
    name: row.name,
    instructions: row.session?.taskTemplate ?? '',
    model: row.session?.model ?? null,
    access: access && { objects: access.objects, default: access.default, askFirst: access.askFirst },
    acceptance: access?.acceptance ?? [],
    savedBy: row.addedBy,
    updatedAt: row.updatedAt,
  };
}

/** The session's agents, oldest assignment first. Cached under the tenant's assignment token, which every write bumps. */
export async function listSessionAgents(db: Db, env: Env, tenantId: number, sessionId: string): Promise<SessionAgentView[]> {
  const rows = await new AgentAssignmentService(db, env).list(tenantId, 'canvas', scopeOf(sessionId));
  return [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(toSessionAgentView);
}

/**
 * The assignment rows `refs` may stand for, read from the DATABASE: an access decision never acts on a cached grant.
 * More than one row means the caller's id is ambiguous, which the caller must refuse.
 */
export async function findSessionAgents(db: Db, env: Env, { tenantId, sessionId }: SessionOfTenant, refs: readonly string[]): Promise<AgentAssignment[]> {
  const rows = await new AgentAssignmentService(db, env).listFresh(tenantId, 'canvas', scopeOf(sessionId));
  return rows.filter((row) => refs.includes(row.agentRef));
}

/** Create or replace one agent's assignment in the session. */
export async function saveSessionAgent(db: Db, env: Env, session: SessionOfTenant, input: SaveSessionAgentInput): Promise<SessionAgentView> {
  if (!isSessionAgentRef(input.agentKind, input.agentRef)) {
    throw new ValidationError(`'${input.agentRef}' does not name a ${input.agentKind} agent`);
  }
  const [existing] = await findSessionAgents(db, env, session, [input.agentRef]);
  if (existing && existing.agentKind !== input.agentKind) {
    throw new ConflictError(`This agent is already assigned to the session as a ${existing.agentKind} agent`);
  }
  // A stored access nobody can read is not widened by a save that leaves it out: the agent keeps being able to do nothing.
  const stored = existing
    ? parseSessionAgentAccess(existing.session?.access) ?? { ...DEFAULT_SESSION_AGENT_ACCESS, default: 'none' as const }
    : DEFAULT_SESSION_AGENT_ACCESS;
  const access: SessionAgentAccess = { ...stored, ...input.access, acceptance: input.acceptance ?? stored.acceptance };
  const row = await new AgentAssignmentService(db, env).assign(session.tenantId, {
    agentKind: input.agentKind,
    agentRef: input.agentRef,
    scope: 'canvas',
    scopeId: scopeOf(session.sessionId),
    name: input.name,
    addedBy: input.savedBy,
    session: {
      taskTemplate: input.instructions === undefined ? existing?.session?.taskTemplate ?? null : input.instructions.trim() || null,
      model: input.model === undefined ? existing?.session?.model ?? null : input.model,
      access,
    },
  });
  return toSessionAgentView(row);
}

/** Take one agent out of the session. False when it was not in it. */
export async function removeSessionAgent(db: Db, env: Env, session: SessionOfTenant, agentRef: string): Promise<boolean> {
  const { tenantId } = session;
  const scopeId = scopeOf(session.sessionId);
  const rows = await findSessionAgents(db, env, session, [agentRef]);
  const service = new AgentAssignmentService(db, env);
  const removed = await Promise.all(rows.map((row) => service.unassign(tenantId, row.id, { scope: 'canvas', scopeId })));
  return removed.some(Boolean);
}

/** A deleted session has no agents. Every deletion path ends here. `env` is the request's when the caller has no handle on it. */
export function removeAllSessionAgents(db: Db, tenantId: number, sessionId: string, env?: Env): Promise<number> {
  return new AgentAssignmentService(db, env).unassignTarget(tenantId, 'canvas', scopeOf(sessionId));
}
