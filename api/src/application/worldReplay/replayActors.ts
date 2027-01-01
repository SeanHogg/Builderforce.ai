/**
 * World replay — who the records name: each actor's id in the World, and the names of a whole page's actors in at most
 * three reads (people, agents, hosts), never one per record.
 */
import { inArray } from 'drizzle-orm';
import { worldContributorId, worldHostId, worldPersonId } from '@builderforce/agent-world/replay-page';
import { agentHosts, users } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { resolveAgentIdentities } from '../brain/agentDisplayNames';
import { displayName } from '../kanban/assigneeName';
import { DEFAULT_CLOUD_REF } from '../runtime/cloudAgent/agent';
import type { DbHandle } from '../shared/dbHandle';
import type { ReplayActor } from './replayModel';

const WORLD_ID: Readonly<Record<ReplayActor['kind'], (ref: string) => string>> = {
  person: worldPersonId,
  agent: (ref) => ref,
  host: worldHostId,
  contributor: (ref) => worldContributorId(Number(ref)),
};

export const actorWorldId = (actor: ReplayActor): string => WORLD_ID[actor.kind](actor.ref);

/** How the three member kinds the records spell (`human`, `cloud_agent`, `host_agent`; a marketplace `hire` is a person). */
const ACTOR_KIND: Readonly<Record<string, 'person' | 'agent' | 'host'>> = {
  human: 'person', hire: 'person', user: 'person', cloud_agent: 'agent', agent: 'agent', host_agent: 'host',
};

export const MEMBER_ACTOR_KINDS: readonly string[] = Object.keys(ACTOR_KIND);

/** The actor a record names by kind and ref, or null for one nobody is behind (the system, an API key). */
export function memberActor(kind: string, ref: string | null, name?: string): ReplayActor | null {
  const actor = ACTOR_KIND[kind];
  return actor && ref ? { kind: actor, ref, ...(name ? { name } : {}) } : null;
}

/** The actor of a run: the cloud agent it names, the host it ran on, or the platform's own cloud agent. */
export function runActor(run: { cloudAgentRef: string | null; agentHostId: number | null }): ReplayActor {
  if (run.cloudAgentRef) return { kind: 'agent', ref: run.cloudAgentRef };
  return run.agentHostId !== null ? { kind: 'host', ref: String(run.agentHostId) } : { kind: 'agent', ref: DEFAULT_CLOUD_REF };
}

/** World id → name. An actor whose account or agent is gone keeps its ref as its name, as everywhere else. */
export async function nameActors(db: DbHandle, tenantId: number, actors: readonly ReplayActor[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unnamed: Record<'person' | 'agent' | 'host', Set<string>> = { person: new Set(), agent: new Set(), host: new Set() };
  for (const actor of actors) {
    if (actor.name) names.set(actorWorldId(actor), actor.name);
    else if (actor.kind !== 'contributor') unnamed[actor.kind].add(actor.ref);
  }
  const people = [...unnamed.person];
  const hosts = [...unnamed.host].map(Number).filter(Number.isInteger);
  const [userRows, agents, hostRows] = await Promise.all([
    people.length
      ? db.select({ id: users.id, displayName: users.displayName, username: users.username, email: users.email }).from(users).where(inArray(users.id, people))
      : [],
    resolveAgentIdentities(db, tenantId, [...unnamed.agent]),
    hosts.length
      ? db.select({ id: agentHosts.id, name: agentHosts.name }).from(agentHosts).where(scopedToTenant(agentHosts, tenantId, inArray(agentHosts.id, hosts)))
      : [],
  ]);
  const named = (id: string, name: string) => { if (!names.has(id)) names.set(id, name); };
  for (const row of userRows) named(worldPersonId(row.id), displayName(row, row.id));
  for (const [ref, identity] of agents) named(ref, ref === DEFAULT_CLOUD_REF ? 'BuilderForce Cloud' : identity.name);
  for (const row of hostRows) named(worldHostId(row.id), row.name);
  return names;
}
