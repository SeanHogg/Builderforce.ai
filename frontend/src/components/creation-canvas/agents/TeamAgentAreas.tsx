import { useMemo, type ReactNode } from 'react';
import { AgentAreasProvider } from '@seanhogg/builderforce-brain-ui';
import { memberAreas } from '@/lib/sessionAgents/sessionAgentRoster';
import { useTeamRoster } from '@/lib/team/useTeamRoster';

/** Tells every avatar on the canvas the areas the workspace gave its own agents, so each wears its area's colour as its figure does. */
export function TeamAgentAreas({ children }: { children: ReactNode }) {
  const { members } = useTeamRoster();
  const areas = useMemo(() => memberAreas(members), [members]);
  return <AgentAreasProvider areas={areas}>{children}</AgentAreasProvider>;
}
