import { createContext, useContext, type ReactNode } from 'react';
import { useCanvasComposerSeed } from '@/lib/brain/canvasComposerSeed';
import { useCanvasHost } from './canvasHostContext';
import { useCanvasActions } from './canvasActionsContext';
import { useCanvasRuntime } from './canvasRuntimeContext';
import { useCanvasBoard, useCanvasBoardState } from './canvasBoardContext';
import { useCanvasSessionFacts, useCanvasSessionState } from './chrome/canvasSessionContext';
import { useCanvasPromptPlacement } from './chrome/useCanvasPromptPlacement';
import { useAppAgentDeclarationHost } from './agents/useAppAgentDeclarationHost';
import { useCanvasConversationProps } from './stage/useCanvasConversationProps';
import { CanvasComposer } from './CanvasComposer';

/**
 * HOW THE PERSON TALKS TO BRAIN, decided once: where the prompt sits (`useCanvasPromptPlacement`), THE ONE composer element, the
 * app-agent declaration beside it and the live conversation both of its full-size placements take. The prompt is deliberately NOT
 * part of the Brain surface — it stays reachable whether Brain is inline, docked to either edge or closed — and is drawn in exactly
 * one of its three homes (floating over the board, the Brain panel's last row, the chat surface's footer), each of which READS it here.
 */
function useBuildCanvasChat() {
  const { hostSurfaces } = useCanvasHost();
  const { canEdit } = useCanvasSessionFacts();
  const { nodes, edges, selectedNode, setNotice } = useCanvasBoard();
  const {
    presentMode, promptPlacement, setPromptPlacement, surface, surfaceDef, modeGate, canvasComposerId, prompt, setPrompt, phoneViewport, actionsOpen, toggleActionsSheet,
    brainRunStartedAt, brainTrace, scopeMode, setScopeMode, setTwilioPromptSelected, thinking, modelSelection, setModelSelection, canvasModelOptions, modelIdentity,
    composerDockRef, openObjectPicker,
  } = useCanvasBoardState();
  const { autoApply, sessionMode } = useCanvasSessionState();
  const {
    lensDef, cardsEditable, updateBrainDock, scopeLabel, effectiveSelectedIds, evermindProjectId, memoryEnabled, memoryLoading, setMemoryMode, setAutoApplyMode, setSessionMode,
    runShapingControls, failoverControl, canvasComposer, joinedCollaborator,
  } = useCanvasRuntime();
  const { turns, intake, brain } = useCanvasActions();
  const { brainDockDrawn, placement: effectivePromptPlacement, inBrainPanel: promptInBrainPanel, control: promptControlProps, panelMoves: promptMoves } = useCanvasPromptPlacement({
    presentMode, openBrainDock: () => updateBrainDock({ open: true }), hostOwnsSurface: !!hostSurfaces?.[surface], brainIsSurface: surfaceDef.brainIsSurface, preference: promptPlacement,
    setPreference: setPromptPlacement, brainSurfaceOpen: brain.brainSurfaceOpen, brainPlacement: brain.brainPlacement, lensPlacement: lensDef.promptPlacement, askingMode: modeGate.asking,
  });
  const composerSeedFocus = useCanvasComposerSeed({ value: prompt, setValue: setPrompt, reveal: () => { if (effectivePromptPlacement === 'closed') setPromptPlacement('float'); } });
  // A reader who may not write is offered no way to declare an agent in the app.
  const agentDeclaration = useAppAgentDeclarationHost(canEdit ? intake.boardProjectId : null, setNotice);
  const composer = !presentMode && effectivePromptPlacement !== 'closed' && <CanvasComposer
    docked={promptInBrainPanel} surface={surfaceDef.id} editable={cardsEditable} preferAsk={phoneViewport && brain.brainSurfaceOpen}
    onAsk={() => turns.startCanvasTurn()} onCaptureIdea={intake.captureIdeaFromComposer} appAgents={agentDeclaration.appAgents} hostRef={composerDockRef} actions={{ open: actionsOpen, onToggle: toggleActionsSheet }}
    runStartedAt={brainRunStartedAt} brainIsSurface={surfaceDef.brainIsSurface}
    promptPlacement={promptPlacement} setPromptPlacement={setPromptPlacement} brainDockDrawn={brainDockDrawn} updateBrainDock={updateBrainDock}
    scope={{ mode: scopeMode, setMode: setScopeMode, autoLabel: scopeLabel, selectionCount: effectiveSelectedIds.length, frameSelected: selectedNode?.data.kind === 'frame' }}
    memoryProjectId={evermindProjectId} memoryLoading={memoryLoading} onTwilioJourney={setTwilioPromptSelected} applyTemplate={intake.applyTemplate} {...canvasComposer}
    input={{
      // NEVER disabled while Brain works: an empty composer offers Stop, typing queues the next turn.
      value: prompt, onChange: setPrompt, focusToken: composerSeedFocus, running: thinking, onStop: turns.stopCanvasRun, queued: turns.queuedTurns, modeGate, composerId: canvasComposerId,
      onAttach: intake.attachCanvasArtifact, onAddContext: openObjectPicker, autoMode: autoApply, onAutoModeChange: setAutoApplyMode,
      modelSelection, modelOptions: canvasModelOptions, onModelSelectionChange: setModelSelection, modelIdentity,
      chatMode: sessionMode, onChatModeChange: setSessionMode, memoryEnabled, onMemoryChange: setMemoryMode,
      effort: runShapingControls.effort, onEffortChange: runShapingControls.setEffort, thinking: runShapingControls.thinking, onThinkingChange: runShapingControls.setThinking, contextUsage: brain.brainContextUsage, failover: failoverControl,
    }}
  />;
  // ONE conversation, two placements: the chat SURFACE and the edge DOCK are spread the same memoized bundle, so they cannot drift into two chats.
  const conversation = useCanvasConversationProps({ brain, trace: brainTrace, nodes, edges, joinedCollaborator, refusal: brain.brainRefusal });
  return { brainDockDrawn, effectivePromptPlacement, promptInBrainPanel, promptControlProps, promptMoves, agentDeclaration, composer, conversation };
}

export type CanvasChat = ReturnType<typeof useBuildCanvasChat>;

const CanvasChatContext = createContext<CanvasChat | null>(null);

/** The raw provider, for a test that already holds the value. */
export const CanvasChatValueProvider = CanvasChatContext.Provider;

export function CanvasChatProvider({ children }: { children: ReactNode }) {
  const chat = useBuildCanvasChat();
  return <CanvasChatContext.Provider value={chat}>{children}</CanvasChatContext.Provider>;
}

export function useCanvasChat(): CanvasChat {
  const value = useContext(CanvasChatContext);
  if (!value) throw new Error('useCanvasChat must be read inside CanvasChatProvider');
  return value;
}
