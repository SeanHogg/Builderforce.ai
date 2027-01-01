import { useWorldOnStage } from '../stage/useWorldOnStage';
import { AppHealthPill } from '../chrome/AppHealthPill';
import { PromptPlacementControl } from '../chrome/PromptPlacementControl';
import { StudioHeaderActions, StudioPrimaryActions } from '../chrome/StudioHeaderActions';
import { CanvasTopChrome } from '../chrome/CanvasTopChrome';
import { CanvasDesktopCommandBar } from '../chrome/CanvasDesktopCommandBar';
import { CanvasInviteSheet } from '../chrome/CanvasInviteSheet';
import { CanvasBoardMenu } from '../chrome/CanvasBoardMenu';
import { useCanvasLiveSlice, useCanvasNoticeText, useCanvasRefsSlice, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * The header: the top chrome with its command bar, and the three sheets it hands to whichever host draws the bar (the invite sheet,
 * the board menu and the people/terminal actions). It is the ONE place the session's identity and its actions are drawn — and it
 * draws neither a Publish/Stop button nor a status chip: running and publishing belong to the phase bar and the composer. No props:
 * it places the pieces, and each piece reads the host, the board, the session, the runtime and the actions it needs.
 */
export function CanvasHeaderRegion() {
  const { hostSurfaces, onExitToLibrary, workspaceSwitcher } = useCanvasHost();
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { notice } = useCanvasNoticeText();
  const { surface, setSurface, barCollapsed } = useCanvasSurfaceSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const title = useShownBoardName();
  const { topChromeSpaceRef } = useCanvasRefsSlice();
  const { presentMode } = useCanvasLiveSlice();
  const { lensDef, sessionApp, showApp } = useCanvasLensScope();
  const { rosterMembers } = useCanvasActionGroup('brain');
  const handlers = useCanvasHandlers();
  const { promptControlProps } = useCanvasChatPlacement();
  const worldOnStage = useWorldOnStage();
  if (!lensDef.chrome.topChrome) return null;
  return <CanvasTopChrome worldTools={worldOnStage}
    phoneViewport={phoneViewport} topChromeRef={topChromeSpaceRef} title={title} setSurface={setSurface}
    collapsed={barCollapsed} roster={rosterMembers} share={handlers.share} inviteMenu={<CanvasInviteSheet />} boardMenu={<CanvasBoardMenu />} onExitToLibrary={onExitToLibrary} notice={notice} sessionId={hostSurfaces ? null : sessionId}
    workspaceSwitcher={workspaceSwitcher}
    actions={<StudioPrimaryActions />}
    showProjectActions={persistence === 'server'}
    commands={lensDef.chrome.commandBar && <CanvasDesktopCommandBar />}
    secondaryActions={<StudioHeaderActions />}
    promptControl={promptControlProps && <PromptPlacementControl {...promptControlProps} />}
    health={!hostSurfaces && !presentMode && surface !== 'app' && <AppHealthPill onlyProblems={phoneViewport && worldOnStage} />}
  />;
}
