// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { canvasChromeShows } from '@/lib/canvasChrome';
import { TeamBar } from '@/components/team/TeamBar';
import type { useCanvasBrainSurface } from '../hooks/useCanvasBrainSurface';
import { CanvasRoster, type CanvasRosterProps } from './CanvasRoster';

export interface StudioPeopleProps extends CanvasRosterProps {
  seatedAgents: ReturnType<typeof useCanvasBrainSurface>['seatedAgents'];
  collapsed: boolean;
}

/**
 * WHO IS HERE, who works here, and how to bring somebody in — one set in the header.
 * The roster is status, so it survives the collapse; the invite chip is an action and does not.
 */
export function StudioPeople({ members, followingUserId, currentUserId, setFollowingUserId, seatedAgents, collapsed }: StudioPeopleProps) {
  if (!canvasChromeShows('roster', collapsed)) return null;
  return <>
    <CanvasRoster members={members} followingUserId={followingUserId} currentUserId={currentUserId} setFollowingUserId={setFollowingUserId} />
    <TeamBar variant="bar" onBoard={seatedAgents} />
  </>;
}
