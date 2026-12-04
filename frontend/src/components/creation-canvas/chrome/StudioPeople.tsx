// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasSessionActionId } from '@/lib/canvasSessionActions';
import { TeamBar } from '@/components/team/TeamBar';
import { CanvasSessionActions, type CanvasSessionActionHandler } from '../CanvasSessionActions';
import type { useCanvasBrainSurface } from '../hooks/useCanvasBrainSurface';
import { CanvasRoster, type CanvasRosterProps } from './CanvasRoster';
import styles from '../styles/commandBar.module.css';

export interface StudioPeopleProps extends CanvasRosterProps {
  seatedAgents: ReturnType<typeof useCanvasBrainSurface>['seatedAgents'];
  surface: CanvasSurfaceId;
  handlers: Record<CanvasSessionActionId, CanvasSessionActionHandler>;
  /** The invite sheet Share opens — it anchors against the chip that opens it. */
  inviteMenu: ReactNode;
  collapsed: boolean;
}

/**
 * WHO IS HERE, who works here, and how to bring somebody in — one set in the header.
 * The roster is status, so it survives the collapse; the invite chip is an action and does not.
 */
export function StudioPeople({ members, followingUserId, currentUserId, setFollowingUserId, seatedAgents, surface, handlers, inviteMenu, collapsed }: StudioPeopleProps) {
  if (!canvasChromeShows('roster', collapsed)) return null;
  return <>
    <CanvasRoster members={members} followingUserId={followingUserId} currentUserId={currentUserId} setFollowingUserId={setFollowingUserId} />
    <TeamBar variant="bar" onBoard={seatedAgents} />
    {canvasChromeShows('actions', collapsed) && <span className={styles.rosterInviteAnchor} data-testid="canvas-roster-invite">
      <CanvasSessionActions variant="roster" surface={surface} handlers={handlers} />
      {inviteMenu}
    </span>}
  </>;
}
