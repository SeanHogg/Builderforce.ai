import { useWorldOnStage } from '../stage/useWorldOnStage';
import { AppHealthPill } from '../chrome/AppHealthPill';
import { PromptPlacementControl } from '../chrome/PromptPlacementControl';
import { SessionHeaderParts } from '../chrome/SessionHeaderParts';
import { CanvasTopChrome } from '../chrome/CanvasTopChrome';
import { CanvasDesktopCommandBar } from '../chrome/CanvasDesktopCommandBar';
import { CanvasInviteSheet } from '../chrome/CanvasInviteSheet';
import { CanvasBoardMenu } from '../chrome/CanvasBoardMenu';
import { useTerminalHotkey } from '../chrome/useTerminalHotkey';
import { useCanvasLiveSlice, useCanvasNoticeText, useCanvasRefsSlice, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasComposerRuntime, useCanvasLensScope } from '../canvasRuntimeContext';
import { useCanvasHandlers } from '../chrome/useCanvasSessionActionHandlers';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** The Brain button. On a surface that IS the conversation, putting the chat away shows the World. */
function useHeaderBrain() {
  const { surfaceDef: { brainIsSurface }, setSurface } = useCanvasSurfaceSlice();
  const { brainDockDrawn } = useCanvasChatPlacement();
  const { updateBrainDock } = useCanvasComposerRuntime();
  return {
    shown: brainDockDrawn || brainIsSurface,
    toggle: () => { if (brainIsSurface) setSurface('room'); else updateBrainDock({ open: !brainDockDrawn }); },
  };
}

/** Ctrl+` opens the session app's terminal from a desktop's keyboard. A host that keeps the session itself is offered no chord. */
function useHeaderTerminalKey(offered: boolean) {
  const { hostSurfaces, stageActive } = useCanvasHost();
  const { surface } = useCanvasSurfaceSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const { presentMode } = useCanvasLiveSlice();
  const { sessionApp, showApp } = useCanvasLensScope();
  useTerminalHotkey({ appId: sessionApp?.app?.store.id ?? null, enabled: offered && stageActive && !phoneViewport && !presentMode && !hostSurfaces, surface, openApp: showApp });
}

/**
 * The header: the World's ONE header over the page, and the sheet its Share opens. What a person does with the board is not here:
 * it stands in the World, or, for a surface drawn on its own, in the row under this. No props: it places the pieces, and each piece
 * reads the host, the board, the session, the runtime and the actions it needs.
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
  const { lensDef } = useCanvasLensScope();
  const { share } = useCanvasHandlers();
  const { promptControlProps } = useCanvasChatPlacement();
  const worldOnStage = useWorldOnStage();
  const brain = useHeaderBrain();
  useHeaderTerminalKey(lensDef.chrome.topChrome);
  if (!lensDef.chrome.topChrome) return null;
  const commands = phoneViewport ? <CanvasBoardMenu /> : lensDef.chrome.commandBar && <CanvasDesktopCommandBar />;
  return <CanvasTopChrome worldTools={worldOnStage}
    topChromeRef={topChromeSpaceRef} title={title} setSurface={setSurface} collapsed={barCollapsed}
    session={<SessionHeaderParts saved={!hostSurfaces} />}
    brain={brain}
    onShare={share.available !== false && !share.disabled ? share.run : undefined}
    sheets={<CanvasInviteSheet />}
    sessionId={hostSurfaces ? null : sessionId}
    onExitToLibrary={onExitToLibrary}
    workspaceSwitcher={workspaceSwitcher}
    showProjectActions={persistence === 'server'}
    commands={commands}
    promptControl={!phoneViewport && promptControlProps && <PromptPlacementControl {...promptControlProps} />}
    notice={notice}
    health={!hostSurfaces && !presentMode && surface !== 'app' && <AppHealthPill onlyProblems={worldOnStage} />}
  />;
}
