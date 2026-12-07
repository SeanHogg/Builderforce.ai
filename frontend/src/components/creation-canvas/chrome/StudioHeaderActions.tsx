// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import type { ReactNode } from 'react';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { StudioSyncIndicator } from '@/components/studio/StudioSyncStatus';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { BoardActionButtons } from './CanvasTopBarActions';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import { useCanvasSessionFacts } from './canvasSessionContext';
import styles from '../styles/studioHeader.module.css';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { useTerminalHotkey } from './useTerminalHotkey';
import { CanvasRunButton } from './CanvasRunButton';
import { CanvasSaveChip } from './CanvasSaveChip';
import { StudioPeople, type StudioPeopleProps } from './StudioPeople';

export interface StudioHeaderActionsProps {
  people: StudioPeopleProps;
  surface: CanvasSurfaceId;
  openApp: () => void;
  /** An embedding host owns persistence, so it is offered no "saved in this browser" chip. */
  hosted: boolean;
  /** Ctrl+` — the session app's workspace id (null without one), and whether this stage takes keys. */
  terminal: { appId: WorkspaceId | null; enabled: boolean };
}

/** Secondary header actions and the desktop terminal shortcut. */
export function StudioHeaderActions({ people, surface, openApp, hosted, terminal }: StudioHeaderActionsProps) {
  // Mounted with the header, so it is the desktop's chord and exists once.
  useTerminalHotkey({ appId: terminal.appId, enabled: terminal.enabled && !hosted, surface, openApp });
  return <StudioPeople {...people} />;
}

export function StudioPrimaryActions({ handlers, inviteMenu, openApp }: {
  openApp?: () => void;
  handlers: Record<'share' | 'publish', CanvasSessionActionHandler>;
  inviteMenu: ReactNode;
}) {
  const { runControl } = useContributedSurfaceActions();
  return (
    <div className={styles.shareAnchor} data-testid="canvas-roster-invite">
      <BoardActionButtons
        share={handlers.share}
        run={openApp ? <CanvasRunButton onRun={openApp} /> : runControl}
        publish={handlers.publish}
      />
      {inviteMenu}
    </div>
  );
}

export function StudioPersistence() {
  const { persistence } = useCanvasSessionFacts();
  return persistence === 'local' ? <CanvasSaveChip /> : <StudioSyncIndicator />;
}
