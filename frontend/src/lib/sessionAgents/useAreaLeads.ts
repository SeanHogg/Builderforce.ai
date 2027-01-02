import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { AreaLead } from '@builderforce/agent-world/stage';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import type { ViewerSession } from '@/lib/viewerSession';
import { workspaceLeads } from './workspaceLeads';

/**
 * Who leads each area, and what it does there in the agent picker's own words, for the World's towns and the menu's lists of
 * their places. The roster is the one every other reader shares; signed out nothing is asked, and the leads are the built-in ones.
 */
export function useAreaLeads({ ready, hasTenant, tenantId }: Pick<ViewerSession, 'ready' | 'hasTenant' | 'tenantId'>): readonly AreaLead[] {
  const t = useTranslations('sessionAgents.picker');
  const { members } = useTeamRoster(hasTenant);
  return useMemo(
    () => workspaceLeads(members, { ready, hasTenant, tenantId }).map((lead) => ({ ...lead, duty: t(`area.${lead.area}`) })),
    [members, ready, hasTenant, tenantId, t],
  );
}
