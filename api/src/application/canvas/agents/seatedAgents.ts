/**
 * HOW A WORKSPACE'S AGENTS ARE LISTED NOW, and one assignment per agent.
 *
 * A built-in agent is listed under its own row while that is active, as the team roster lists it, and under its seat otherwise. It
 * is the same agent either way (`builtinAgentSpelling.ts`), so what was saved or run under one spelling is found under the other.
 */
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import type { AgentAssignment } from '../../agent/AgentAssignmentService';
import { builtinAgentByKind, listBuiltinAgentRows, type BuiltinAgentRow } from '../../agent/builtinAgentRef';
import { builtinKindOf, rowRefOf, seatRefOf } from './builtinAgentSpelling';
import { stricterAccess } from './sessionAgentAccess';
import { isSeatAgentRef } from './sessionAgentIdentity';

export interface AgentRefs {
  /** What a ref is compared by: two refs are one agent when this is equal. */
  canonical: (ref: string) => string;
  /** What the agent is listed under. */
  shown: (ref: string) => string;
}

export function agentRefsFrom(tenantId: number, rows: readonly BuiltinAgentRow[]): AgentRefs {
  // A built-in agent made before ids had their present form is known by its row.
  const kindOfRow = new Map(rows.map((row) => [row.id, row.kind]));
  const active = builtinAgentByKind(rows.filter((row) => row.active));
  const kindOf = (ref: string) => builtinKindOf(tenantId, ref) ?? kindOfRow.get(ref);
  return {
    canonical: (ref) => {
      const kind = kindOf(ref);
      return kind ? rowRefOf(tenantId, kind) : ref;
    },
    shown: (ref) => {
      const kind = kindOf(ref);
      return kind ? active.get(kind)?.id ?? seatRefOf(kind) ?? ref : ref;
    },
  };
}

export async function agentRefsOfTenant(db: Db, env: Env, tenantId: number): Promise<AgentRefs> {
  return agentRefsFrom(tenantId, await listBuiltinAgentRows(db, env, tenantId));
}

/** `row` under the ref its agent is listed by. Only the workspace's own agents have two spellings. */
export function listedRow<T extends Pick<AgentAssignment, 'agentKind' | 'agentRef'>>(row: T, refs: AgentRefs): T {
  if (row.agentKind !== 'builtin' && row.agentKind !== 'workforce') return row;
  const agentRef = refs.shown(row.agentRef);
  return agentRef === row.agentRef ? row : { ...row, agentRef, agentKind: isSeatAgentRef(agentRef) ? 'builtin' : 'workforce' };
}

/**
 * `rows` of one session under their listed refs, one per agent. Where one agent was saved twice, it does what the last save says
 * with the STRICTER access of the two: nobody chose the looser one for it knowing about the other.
 */
export function oneRowPerAgent(rows: readonly AgentAssignment[], refs: AgentRefs): AgentAssignment[] {
  const held = new Map<string, AgentAssignment>();
  for (const row of [...rows].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))) {
    const named = listedRow(row, refs);
    const key = `${named.agentKind}|${named.agentRef}`;
    const earlier = held.get(key);
    held.set(key, earlier?.session && named.session
      ? { ...named, session: { ...named.session, access: stricterAccess(earlier.session.access, named.session.access) } }
      : named);
  }
  return [...held.values()];
}
