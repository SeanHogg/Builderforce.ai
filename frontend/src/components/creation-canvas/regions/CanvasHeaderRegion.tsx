import { CanvasAppPanel } from '@/components/apps/CanvasAppPanel';
import { AppHealthPill } from '../chrome/AppHealthPill';
import { PromptPlacementControl } from '../chrome/PromptPlacementControl';
import { StudioHeaderActions, StudioPrimaryActions } from '../chrome/StudioHeaderActions';
import { CanvasTopChrome } from '../chrome/CanvasTopChrome';
import { boardUsesTwilio, CanvasDesktopCommandBar } from '../chrome/CanvasDesktopCommandBar';
import { CanvasInviteSheet } from '../chrome/CanvasInviteSheet';
import { CanvasBoardMenu } from '../chrome/CanvasBoardMenu';
import { CanvasTemplateMenu } from '../chrome/CanvasTemplateMenu';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasChat } from '../canvasChatContext';
import { useCanvasSessionControls, useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';

/**
 * The header: the top chrome with its command bar, and the three sheets it hands to whichever host draws the bar (the invite sheet,
 * the board menu and the people/terminal actions). It is the ONE place the session's identity and its actions are drawn — and it
 * draws neither a Publish/Stop button nor a status chip: running and publishing belong to the phase bar and the composer. No props:
 * everything is read from the host, the board, the session, the runtime and the actions.
 */
export function CanvasHeaderRegion() {
  const { hostSurfaces, onExitToLibrary, workspaceSwitcher, stageActive } = useCanvasHost();
  const { sessionId, persistence, canEdit } = useCanvasSessionFacts();
  const { connectedAccountGate } = useCanvasSessionControls();
  const { nodes, selectedNode, notice } = useCanvasBoard();
  const {
    title, surface, surfaceDef, setSurface, barCollapsed, setBarCollapsed, phoneViewport, topChromeSpaceRef, runnableApp, presentMode, twilioPromptSelected, shareOpen, closeShareSheet,
    moreOpen, closeMoreMenu, toggleMoreMenu, minimapOpen, setMinimapOpen, canvasGesture, setCanvasGesture, showHidden, setShowHidden, branchParentId, connectionKind,
    setConnectionKind, connectionStyle, setTemplateOpen, templateOpen, templateBrowser, serverTemplates, framePresets, inviteDraft, setPrompt, followingUserId, setFollowingUserId,
  } = useCanvasBoardState();
  const { dockPanel, toggleDockPanel, setConversationOpen } = useCanvasSessionState();
  const { lensDef, showApp, lockBlocked, sessionApp, sharedRoom, inRoom, currentUserId, allMembers, setAllMembers, pendingInvitations, setPendingInvitations, sectionTour } = useCanvasRuntime();
  const { handlers, interaction, intake, files, view, brain } = useCanvasActions();
  const { promptControlProps } = useCanvasChat();

  const inviteMenu = <CanvasInviteSheet open={shareOpen} onClose={closeShareSheet} inRoom={inRoom} sharedRoom={sharedRoom} draft={inviteDraft} currentUserId={currentUserId} allMembers={allMembers} setAllMembers={setAllMembers} pendingInvitations={pendingInvitations} setPendingInvitations={setPendingInvitations} onExport={files.exportSession} />;
  const boardMenu = <CanvasBoardMenu
    open={moreOpen} onToggle={toggleMoreMenu} onClose={closeMoreMenu} phoneViewport={phoneViewport} showsBoard={surfaceDef.showsBoard}
    onZoomIn={view.zoomInAction} onZoomOut={view.zoomOutAction} onFit={view.fitViewAction} onArrange={view.cleanLayout} minimapOpen={minimapOpen} setMinimapOpen={setMinimapOpen}
    gesture={canvasGesture} setGesture={setCanvasGesture} threeD={view.threeDControls} dockPanel={dockPanel} toggleDockPanel={toggleDockPanel} allowPanel={connectedAccountGate}
    onTemplates={() => setTemplateOpen(true)} setConversationOpen={setConversationOpen} onHistory={files.openHistory} onTutorial={sectionTour.openOffer}
    showHidden={showHidden} setShowHidden={setShowHidden} onBranch={intake.createBranch} onMerge={branchParentId ? intake.prepareMerge : undefined}
    projectActions={(phoneViewport || hostSurfaces) && persistence === 'server' && <CanvasAppPanel sessionId={sessionId} />}
    connectors={{ kind: connectionKind, onKindChange: setConnectionKind, style: connectionStyle, onStyleChange: interaction.setConnectionStyle }}
  >
    <CanvasTemplateMenu open={templateOpen} onClose={() => setTemplateOpen(false)} browser={templateBrowser} onPrompt={setPrompt} onPack={intake.applyTemplate} serverTemplates={serverTemplates} onServerTemplate={intake.applyServerTemplate} framePresets={framePresets} onFramePreset={intake.addFramePreset} />
  </CanvasBoardMenu>;
  if (!lensDef.chrome.topChrome) return null;
  return <CanvasTopChrome
    phoneViewport={phoneViewport} topChromeRef={topChromeSpaceRef} title={title} surface={surface} setSurface={setSurface}
    collapsed={barCollapsed} roster={brain.rosterMembers} share={handlers.share} inviteMenu={inviteMenu} boardMenu={boardMenu} onExitToLibrary={onExitToLibrary} notice={notice} sessionId={hostSurfaces ? null : sessionId}
    workspaceSwitcher={workspaceSwitcher}
    actions={<StudioPrimaryActions openApp={surface === 'graph' && runnableApp ? showApp : undefined} handlers={handlers} inviteMenu={inviteMenu} />}
    showProjectActions={persistence === 'server'} prove={handlers.prove}
    commands={lensDef.chrome.commandBar && <CanvasDesktopCommandBar
      surface={surface} collapsed={barCollapsed} setCollapsed={setBarCollapsed} handlers={handlers} boardMenu={boardMenu}
      canvasUsesTwilio={twilioPromptSelected || boardUsesTwilio(nodes)} selectedNode={selectedNode} captureDisabled={!canEdit || lockBlocked} onCapture={intake.addHostCapture}
    />}
    secondaryActions={<StudioHeaderActions surface={surface} openApp={showApp} hosted={!!hostSurfaces} terminal={{ appId: sessionApp.app?.store.id ?? null, enabled: stageActive && !presentMode }} people={{ members: brain.rosterMembers, followingUserId, currentUserId, setFollowingUserId, seatedAgents: brain.seatedAgents, collapsed: barCollapsed }} />}
    promptControl={promptControlProps && <PromptPlacementControl {...promptControlProps} />}
    health={!hostSurfaces && !presentMode && surface !== 'app' && <AppHealthPill appId={sessionApp.app?.store.id ?? null} openApp={showApp} />}
  />;
}
