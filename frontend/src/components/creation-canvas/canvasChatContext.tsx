import type { ReactNode } from 'react';
import { createGroupContext } from './canvasSliceContext';
import { useCanvasComposerSeed } from '@/lib/brain/canvasComposerSeed';
import { useCanvasHost } from './canvasHostContext';
import { useCanvasActionGroup } from './canvasActionsContext';
import { useCanvasComposerRuntime, useCanvasLensScope } from './canvasRuntimeContext';
import { useCanvasLiveSlice, useCanvasModelSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasPromptSlice, useCanvasRefsSlice, useCanvasSurfaceSlice, useCanvasTurnSlice, useCanvasViewSlice } from './canvasBoardSlices';
import { useCanvasSessionFacts } from './chrome/canvasSessionContext';
import { useSessionProposalsSlice } from './chrome/canvasSessionSlices';
import { useCanvasPromptPlacement } from './chrome/useCanvasPromptPlacement';
import { useAppAgentDeclarationHost } from './agents/useAppAgentDeclarationHost';
import { useCanvasConversationProps } from './stage/useCanvasConversationProps';
import { CanvasComposer } from './CanvasComposer';
import { useHostWorldPorts } from './hostWorld/hostWorldContext';
import { composerShown } from './hooks/brainChatShown';

/**
 * HOW THE PERSON TALKS TO BRAIN, decided once: where the prompt sits (`useCanvasPromptPlacement`), THE ONE composer element, the
 * app-agent declaration beside it and the live conversation both of its full-size placements take. The prompt is deliberately NOT
 * part of the Brain surface — it stays reachable whether Brain is docked to either edge or closed — and is drawn in exactly
 * one of its three homes (floating over the board, the Brain panel's last row, the chat surface's footer), each of which READS it here.
 */
function useBuildCanvasChat() {
  const { hostSurfaces } = useCanvasHost();
  const { canEdit } = useCanvasSessionFacts();
  const { setNotice } = useCanvasNoticeWriters();
  const { presentMode } = useCanvasLiveSlice();
  const { promptPlacement, setPromptPlacement, surface, surfaceDef } = useCanvasSurfaceSlice();
  const { modeGate, canvasComposerId, thinking } = useCanvasTurnSlice();
  const { prompt, setPrompt } = useCanvasPromptSlice();
  const { phoneViewport } = useCanvasViewSlice();
  const { modelSelection, setModelSelection, canvasModelOptions, modelIdentity } = useCanvasModelSlice();
  const { composerDockRef } = useCanvasRefsSlice();
  const { openObjectPicker } = useCanvasPanelsSlice();
  const { autoApply, sessionMode } = useSessionProposalsSlice();
  const { lensDef } = useCanvasLensScope();
  const { updateBrainDock, memoryEnabled, setMemoryMode, setAutoApplyMode, setSessionMode, runShapingControls, failoverControl } = useCanvasComposerRuntime();
  const turns = useCanvasActionGroup('turns');
  const intake = useCanvasActionGroup('intake');
  const brain = useCanvasActionGroup('brain');
  const { brainDockDrawn, placement: effectivePromptPlacement, inBrainPanel: promptInBrainPanel, control: promptControlProps, panelMoves: promptMoves } = useCanvasPromptPlacement({
    presentMode, openBrainDock: () => updateBrainDock({ open: true }), hostOwnsSurface: !!hostSurfaces?.[surface], brainIsSurface: surfaceDef.brainIsSurface, preference: promptPlacement,
    setPreference: setPromptPlacement, brainSurfaceOpen: brain.brainSurfaceOpen, lensPlacement: lensDef.promptPlacement, askingMode: modeGate.asking,
  });
  // A World its host draws shows no composer: a draft goes to the one in the host's chat.
  const askHost = useHostWorldPorts()?.askBrain;
  const composerSeedFocus = useCanvasComposerSeed({ value: askHost ? '' : prompt, setValue: askHost ? (draft) => askHost(draft, true) : setPrompt, reveal: () => { if (effectivePromptPlacement === 'closed') setPromptPlacement('float'); } });
  // A reader who may not write is offered no way to declare an agent in the app.
  const agentDeclaration = useAppAgentDeclarationHost(canEdit ? intake.boardProjectId : null, setNotice);
  const composer = composerShown({ placement: effectivePromptPlacement, presenting: presentMode }) && <CanvasComposer
    docked={promptInBrainPanel} preferAsk={phoneViewport && brain.brainSurfaceOpen} brainDockDrawn={brainDockDrawn}
    onAsk={() => turns.startCanvasTurn()} onCaptureIdea={intake.captureIdeaFromComposer} appAgents={agentDeclaration.appAgents} hostRef={composerDockRef}
    input={{
      // NEVER disabled while Brain works: an empty composer offers Stop, typing queues the next turn.
      value: prompt, onChange: setPrompt, focusToken: composerSeedFocus, running: thinking, onStop: turns.stopCanvasRun, queued: turns.queuedTurns, modeGate, composerId: canvasComposerId,
      onAttach: intake.attachCanvasArtifact, onAddContext: openObjectPicker, autoMode: autoApply, onAutoModeChange: setAutoApplyMode,
      modelSelection, modelOptions: canvasModelOptions, onModelSelectionChange: setModelSelection, modelIdentity,
      chatMode: sessionMode, onChatModeChange: setSessionMode, memoryEnabled, onMemoryChange: setMemoryMode,
      webBrowsing: runShapingControls.webBrowsing, onWebBrowsingChange: runShapingControls.setWebBrowsing,
      executionSteps: runShapingControls.showExecutionSteps, onExecutionStepsChange: runShapingControls.setShowExecutionSteps,
      effort: runShapingControls.effort, onEffortChange: runShapingControls.setEffort, thinking: runShapingControls.thinking, onThinkingChange: runShapingControls.setThinking, contextUsage: brain.brainContextUsage, failover: failoverControl,
    }}
  />;
  // ONE conversation, two placements: the chat SURFACE and the edge DOCK are spread the same memoized bundle, so they cannot drift into two chats.
  const conversation = useCanvasConversationProps();
  return {
    placement: { brainDockDrawn, effectivePromptPlacement, promptInBrainPanel, promptControlProps, promptMoves },
    agentDeclaration: { agentDeclaration },
    composer: { composer },
    conversation: { conversation },
  };
}

export type CanvasChat = ReturnType<typeof useBuildCanvasChat>;

/** The chat, grouped: where the prompt sits, the agent declaration, THE composer element, and the live conversation. `composer` is a fresh element each render — it is its own group so nothing else is re-rendered by it. */
const chat = createGroupContext<CanvasChat>()('useCanvasChat', 'CanvasChatProvider', ['placement', 'agentDeclaration', 'composer', 'conversation']);

/** The raw provider, for a test that already holds the value. */
export const CanvasChatValueProvider = chat.Provider;

/** Where the prompt sits and how its control behaves. */
export const useCanvasChatPlacement = () => chat.useGroup('placement');
/** The app-agent declaration beside the composer. */
export const useCanvasChatAgentDeclaration = () => chat.useGroup('agentDeclaration');
/** THE composer element. */
export const useCanvasChatComposer = () => chat.useGroup('composer');
/** The live conversation both full-size placements take. */
export const useCanvasChatConversation = () => chat.useGroup('conversation');

export function CanvasChatProvider({ children }: { children: ReactNode }) {
  const value = useBuildCanvasChat();
  return <chat.Provider value={value}>{children}</chat.Provider>;
}