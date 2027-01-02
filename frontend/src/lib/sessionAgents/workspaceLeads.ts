/**
 * The agent that leads each area, for the World's towns: the workspace's own by its roster, and with nobody signed in the built-in
 * ones every workspace starts with. Each knows its own ids by the roster's ONE rule (`agentIdentities`). Pure.
 */
import { BUILTIN_AGENT_AREAS, builtinAgentOf, type AgentArea } from '@builderforce/agent-world/identity';
import type { AreaLead } from '@builderforce/agent-world/stage';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import type { ViewerSession } from '@/lib/viewerSession';
import { agentIdentities, sessionAgentOptions } from './sessionAgentRoster';

type Named = Omit<AreaLead, 'is'>;

/** Named as the roster names a seat, and one without a seat of its own by its kind. */
const BUILTIN_LEADS: readonly Named[] = BUILTIN_AGENT_AREAS.flatMap(({ kind, area, lead, seat, domain }) =>
  (lead && seat ? [{ id: domain ? `seat:${domain}` : kind, name: seat, area }] : []));

/** One lead for each area; nobody while it is not known who is looking. */
export function workspaceLeads(members: readonly TeamRosterMember[], { ready, hasTenant, tenantId }: Pick<ViewerSession, 'ready' | 'hasTenant' | 'tenantId'>): readonly AreaLead[] {
  if (!ready && !hasTenant) return [];
  const own = new Map<AgentArea, Named>();
  for (const { lead, area, ref, name } of hasTenant ? sessionAgentOptions(members, [], [], tenantId) : []) {
    if (lead && area && !own.has(area)) own.set(area, { id: ref, name, area });
  }
  const identity = agentIdentities(members, tenantId);
  return (hasTenant ? [...own.values()] : BUILTIN_LEADS).map((lead) => {
    const who = identity(lead.id);
    // A bare kind is the name an app gave an agent of its own, unless it is the lead's id itself.
    return { ...lead, is: (ref) => ref === lead.id || (builtinAgentOf(ref)?.kind !== ref && identity(ref) === who) };
  });
}
