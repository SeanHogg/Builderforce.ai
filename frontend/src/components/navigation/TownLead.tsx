import type { ArcStage } from '@/lib/navGroups';
import { useAreaLeads } from '@/lib/sessionAgents/useAreaLeads';
import { useViewerSession } from '@/lib/viewerSession';

/**
 * The agent that leads a town, and what it does there. It reads the workspace's team, which no page needs before a town's list
 * is open: `TownList` loads it then, in a line that already has its room. The line cuts a long name, so it is whole in its title.
 */
export function TownLead({ stage }: { stage: ArcStage }) {
  const lead = useAreaLeads(useViewerSession()).find(({ area }) => area === stage);
  return lead ? <span title={`${lead.name} · ${lead.duty}`}><b>{lead.name}</b> <span>{lead.duty}</span></span> : null;
}
