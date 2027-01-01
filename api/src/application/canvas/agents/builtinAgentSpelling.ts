/**
 * ONE IDENTITY FOR A BUILT-IN AGENT, from its ref alone.
 *
 * It has two spellings: its seat (`seat:finance`) and the workspace's own row (`cfo-t12`). Both mean its KIND, so refs are
 * compared by kind and never as text, whether the row is there, switched off or deleted. Which of the two is SHOWN depends on the
 * workspace's rows: `seatedAgents.ts`.
 *
 * An agent of another workspace is never one of ours, whatever its id looks like: the number in the id has to be this workspace's.
 */
import { BUILTIN_AGENT_AREAS, builtinAgentOf } from '@builderforce/agent-world/identity';
import { SEAT_AGENT_REF_PREFIX, isSeatAgentRef } from './sessionAgentIdentity';

/** The built-in kind a ref of this workspace names. */
export function builtinKindOf(tenantId: number, ref: string): string | undefined {
  return isSeatAgentRef(ref) || ref.endsWith(`-t${tenantId}`) ? builtinAgentOf(ref)?.kind : undefined;
}

export const rowRefOf = (tenantId: number, kind: string): string => `${kind.replace(/_/g, '-')}-t${tenantId}`;

/** The seat a kind fills, when it fills one. */
export function seatRefOf(kind: string): string | undefined {
  const domain = BUILTIN_AGENT_AREAS.find((agent) => agent.kind === kind)?.domain;
  return domain && `${SEAT_AGENT_REF_PREFIX}${domain}`;
}

/** The one spelling a ref is compared and stored by. It does not change when a row comes or goes. */
export function canonicalAgentRef(tenantId: number, ref: string): string {
  const kind = builtinKindOf(tenantId, ref);
  return kind ? rowRefOf(tenantId, kind) : ref;
}

/** Every spelling `ref`'s agent can have been stored under. */
export function agentRefSpellings(tenantId: number, ref: string): string[] {
  const kind = builtinKindOf(tenantId, ref);
  return [...new Set([ref, ...(kind ? [rowRefOf(tenantId, kind), seatRefOf(kind) ?? ref] : [])])];
}
