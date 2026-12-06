// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { StudioSyncIndicator } from '@/components/studio/StudioSyncStatus';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { BoardActionButtons } from './CanvasTopBarActions';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import { useCanvasSessionFacts } from './canvasSessionContext';
import styles from '../styles/studioHeader.module.css';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { useTerminalHotkey } from './useTerminalHotkey';
import { CanvasRunButton } from './CanvasRunButton';
import { CanvasSaveChip } from './CanvasSaveChip';
import { StudioPeople, type StudioPeopleProps } from './StudioPeople';

export interface StudioHeaderActionsProps {
  people: StudioPeopleProps;
  surface: CanvasSurfaceId;
  /** The App surface would have something to open. */
  runnableApp: boolean;
  openApp: () => void;
  /** An embedding host owns persistence, so it is offered no "saved in this browser" chip. */
  hosted: boolean;
  makeItReal: ReactNode;
  /** Ctrl+` — the session app's workspace id (null without one), and whether this stage takes keys. */
  terminal: { appId: WorkspaceId | null; enabled: boolean };
}

/** Secondary header actions and the desktop terminal shortcut. */
export function StudioHeaderActions({ people, surface, runnableApp, openApp, hosted, makeItReal, terminal }: StudioHeaderActionsProps) {
  const { collapsed } = people;
  // Mounted with the header, so it is the desktop's chord and exists once.
  useTerminalHotkey({ appId: terminal.appId, enabled: terminal.enabled && !hosted, surface, openApp });
  return <>
    <StudioPeople {...people} />
    {/* Only on the board, and only when the App surface has something to open: a surface
        that runs contributes its own Run. */}
    {surface === 'graph' && runnableApp && canvasChromeShows('actions', collapsed) && <CanvasRunButton onRun={openApp} />}
    {canvasChromeShows('handoff', collapsed) && makeItReal}
  </>;
}

export function StudioPrimaryActions({ handlers, hosted, inviteMenu, collapsed }: {
  collapsed: boolean;
  handlers: Record<'share' | 'publish', CanvasSessionActionHandler>;
  hosted: boolean;
  inviteMenu: ReactNode;
}) {
  const { persistence } = useCanvasSessionFacts();
  return <>
    {!hosted && (persistence === 'local' ? <CanvasSaveChip /> : <StudioSyncIndicator />)}
    <div className={styles.shareAnchor} data-testid="canvas-roster-invite">
      <BoardActionButtons share={canvasChromeShows('actions', collapsed) ? handlers.share : null} publish={handlers.publish} />
      {inviteMenu}
    </div>
  </>;
}
