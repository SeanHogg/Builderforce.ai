/**
 * Built-in agent lookup — resolve a tenant's active built-in agent (CTO, Product Owner,
 * Validator, Incident Manager, Security, PR reconciler, …) by its stable `builtin_kind`
 * marker, which survives a rename. ONE lookup, not a per-kind copy: the incident,
 * security, validation, RFP and PR-reconciliation paths each used to carry their own.
 */
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Env } from '../../env';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { ideAgents } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { parseJsonArray } from '../../domain/shared/json';

export interface BuiltinAgentRef {
  id: string;
  name: string;
  bio: string | null;
  skills: string[];
}

/** Skills arrive as a JSON array or an already-decoded one; every entry is coerced to text. */
const parseSkills = (raw: unknown): string[] => parseJsonArray<unknown>(raw).map(String);

const activeOfKind = (tenantId: number, kind: string) =>
  and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.builtinKind, kind), eq(ideAgents.status, 'active'));

/** Resolve a tenant's active built-in agent of the given kind, or null. */
export async function findBuiltinAgentRef(
  db: Db,
  tenantId: number,
  kind: string,
): Promise<BuiltinAgentRef | null> {
  const [row] = await db
    .select({ id: ideAgents.id, name: ideAgents.name, bio: ideAgents.bio, skills: ideAgents.skills })
    .from(ideAgents)
    .where(activeOfKind(tenantId, kind))
    .limit(1);
  if (!row) return null;
  return { id: row.id, name: row.name, bio: row.bio ?? null, skills: parseSkills(row.skills) };
}

/** Just the id — for dispatchers that only assign work, so the row stays one column wide. */
export async function findBuiltinAgentId(db: Db, tenantId: number, kind: string): Promise<string | null> {
  const [row] = await db.select({ id: ideAgents.id }).from(ideAgents).where(activeOfKind(tenantId, kind)).limit(1);
  return row?.id ?? null;
}

/** One of a workspace's OWN built-in agents, switched on or not. */
export interface BuiltinAgentRow {
  id: string;
  kind: string;
  active: boolean;
}

/** Cleared with the team roster (`invalidateTeamCaches`): both answer who fills a seat. */
export const builtinAgentRowsCacheKey = (tenantId: number): string => `agents:builtin:t:${tenantId}`;

/** Bounds a write that does not clear the team caches, as the roster's own does. */
const BUILTIN_AGENT_ROWS_TTL_SECONDS = 120;

/**
 * The workspace's own built-in agents. Cached, so it decides how an agent is SPELLED and never what one may do. An agent hired
 * from another workspace is not here: that row is its owner's.
 */
export function listBuiltinAgentRows(db: Db, env: Env, tenantId: number): Promise<BuiltinAgentRow[]> {
  return getOrSetCached(env, builtinAgentRowsCacheKey(tenantId), async () => {
    const rows = await db
      .select({ id: ideAgents.id, kind: ideAgents.builtinKind, status: ideAgents.status })
      .from(ideAgents)
      .where(and(eq(ideAgents.tenantId, tenantId), isNotNull(ideAgents.builtinKind)));
    return rows.flatMap((row) => (row.kind ? [{ id: row.id, kind: row.kind, active: row.status === 'active' }] : []));
  }, { kvTtlSeconds: BUILTIN_AGENT_ROWS_TTL_SECONDS });
}

/** Who fills each kind's seat. The same one of two rows every time, so the roster and an assignment name the same agent. */
export function builtinAgentByKind<T extends { id: string; kind: string }>(rows: readonly T[]): Map<string, T> {
  const held = new Map<string, T>();
  for (const row of rows) {
    const other = held.get(row.kind);
    if (!other || row.id < other.id) held.set(row.kind, row);
  }
  return held;
}
