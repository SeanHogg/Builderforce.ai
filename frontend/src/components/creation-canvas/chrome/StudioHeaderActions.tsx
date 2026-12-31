// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { CanvasSyncIndicator } from './CanvasSyncStatus';
import { BoardActionButtons } from './CanvasTopBarActions';
import { useCanvasSessionFacts } from './canvasSessionContext';
import { useCanvasHandlers } from './useCanvasSessionActionHandlers';
import { CanvasInviteSheet } from './CanvasInviteSheet';
import styles from '../styles/studioHeader.module.css';
import { useTerminalHotkey } from './useTerminalHotkey';
import { CanvasRunButton } from './CanvasRunButton';
import { CanvasSaveChip } from './CanvasSaveChip';
import { StudioPeople } from './StudioPeople';
import { useCanvasLiveSlice, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasLensScope, useCanvasRoom } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';

/** Secondary header actions and the desktop terminal shortcut (Ctrl+` — it needs the session app's workspace id, and whether this stage takes keys). */
export function StudioHeaderActions() {
  const { hostSurfaces, stageActive } = useCanvasHost();
  const { surface, barCollapsed } = useCanvasSurfaceSlice();
  const { presentMode, followingUserId, setFollowingUserId } = useCanvasLiveSlice();
  const { sessionApp, showApp } = useCanvasLensScope();
  const { currentUserId } = useCanvasRoom();
  const { rosterMembers, seatedAgents } = useCanvasActionGroup('brain');
  // Mounted with the header, so it is the desktop's chord and exists once. An embedding host owns persistence, so it is offered no terminal chord.
  useTerminalHotkey({ appId: sessionApp.app?.store.id ?? null, enabled: stageActive && !presentMode && !hostSurfaces, surface, openApp: showApp });
  return <StudioPeople members={rosterMembers} followingUserId={followingUserId} currentUserId={currentUserId} setFollowingUserId={setFollowingUserId} seatedAgents={seatedAgents} collapsed={barCollapsed} />;
}

/**
 * The global header's primary actions: Share, and the way to open the board's app. It carries no
 * Play/Stop and no Publish — those belong to the object, in the object panel's own header.
 */
export function StudioPrimaryActions() {
  const { surface } = useCanvasSurfaceSlice();
  const { runnableApp } = useCanvasViewSlice();
  const { showApp } = useCanvasLensScope();
  const handlers = useCanvasHandlers();
  return (
    <div className={styles.shareAnchor} data-testid="canvas-roster-invite">
      <BoardActionButtons share={handlers.share} run={(surface === 'graph' || surface === 'room') && runnableApp ? <CanvasRunButton onRun={showApp} /> : null} />
      <CanvasInviteSheet />
    </div>
  );
}

export function StudioPersistence() {
  const { persistence, sessionId } = useCanvasSessionFacts();
  return persistence === 'local' ? <CanvasSaveChip /> : <CanvasSyncIndicator boardId={sessionId} />;
}
