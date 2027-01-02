/** One Brain turn on the board — compose the request, run it, stage its proposals. */
import { beginCanvasTurn, endCanvasTurn } from './canvasTurnLifecycle';
import type { CanvasTurnScope } from '@/lib/canvasTurnScope';
import { type Dispatch, type RefObject, type SetStateAction, useCallback, useRef } from 'react';
import { getStoredTenantToken } from '@/lib/auth';
import { cSuiteCanvasWorkflow, executiveUseCaseFromPrompt } from '@/lib/templates/promptUseCases';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { creationSessionsApi, type CreationSessionSummary, type CreationTimelineMessage } from '@/lib/builderforceApi';
import { newNode } from '../canvasNodeHelpers';
import type { CreationFlowNode } from '../CreationNode';
import { unverifiedCreationClaim } from '@/lib/canvasTurnOutcome';
import type { CanvasTurnState } from '@/lib/canvasTurnState';
import type { BrainRunSettled, RunWindowSources } from '@seanhogg/builderforce-brain-embedded';
import type { BrainEffort } from '@/lib/brain';
import { isRunning, setPendingRunTurn, type BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import type { useTranslations } from 'next-intl';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import { adoptableInitialMessage } from '../brainTurn/adoptableInitialMessage';
import type { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { CanvasNotices } from '@/lib/canvasNotices';
import type { ChatModelSelection } from '@/components/ChatInput';
import type { CanvasJournal } from '@/lib/canvasActionJournal';
import type { GuestLimitRefusal } from '@/lib/guestLimit';
import { canvasTurnSnapshot } from '../brainTurn/turnSnapshot';
import { turnAgentNodes } from '../brainTurn/turnParticipants';
import { runCanvasGroupTurn } from '../brainTurn/runCanvasGroupTurn';
import { useWorkforceChat } from '../brainTurn/useWorkforceChat';
import { type CanvasTurnSettleContext, reportOutcomeFailure, reportTurnSetupFailure, settleCanvasTurnFailure, settleCanvasTurnSuccess } from '../brainTurn/settleCanvasTurn';
import { previewPicksContext, takePreviewPicks } from '@/lib/workspace/previewPick';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import { needsConnection } from '../brainTurn/needsConnection';
import type { CanvasModelRefusal } from '../brainTurn/modelRefusal';
import type { InferenceModeGate } from '@seanhogg/builderforce-brain-ui';
import { useLatestRef } from './useLatestRef';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasModelSlice, useCanvasNoticeWriters, useCanvasPromptSlice, useCanvasRefsSlice, useCanvasSelection, useCanvasTurnSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasComposerRuntime, useCanvasLensScope, useCanvasRoom, useCanvasSync } from '../canvasRuntimeContext';
import { useSessionProposalsSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** The turn's working set — the SHAPE the turn runner and settle step `Pick<…>` from. The hook is handed only `canvasActions`; every other field is read from its provider. */
export interface UseCanvasBrainTurnDeps {
  appendTimeline: (role: 'user' | 'assistant' | 'system', body: string, metadata?: CreationTimelineMessage['metadata'], clientMessageId?: string) => string;
  autoApplyRef: RefObject<boolean>;
  canvasActions: BrainAction<unknown, unknown>[];
  canvasNotices: CanvasNotices;
  /** The in-flight turn's correlation id and start — what Stop records. The run itself
   *  (abort, trace, approvals) lives in the run store under `canvasRunKey(sessionId)`. */
  currentUserId: string | null;
  describeTurnError: (error: unknown, fallbackKey: 'noticeBrainFailed' | 'noticeAgentTestFailed' | 'noticeAgentGroupFailed') => string;
  effectiveSelectedIds: string[];
  evermindProjectId: number | null;
  inFlightRequestRef: RefObject<string>;
  turnScopeRef: RefObject<CanvasTurnScope | null>;
  inFlightUseCaseIdRef: RefObject<string | null>;
  initialPromptSubmittedRef: RefObject<boolean>;
  members: { userId: string; role: CreationSessionSummary['role']; displayName: string | null; avatarUrl?: string | null; lastSeenAt?: string; viewport?: Record<string, unknown>; cursor?: { x?: number; y?: number; } | null; selection?: string[]; typing?: boolean; watchState?: 'all' | 'mentions' | 'muted'; followingUserId?: string | null; }[];
  memoryEnabled: boolean;
  /**
   * THE first-run gate (`useWebTurnGate`) — the SAME instance the canvas composer shows its
   * question through. Every canvas turn passes it: the entry prompt (landing / Studio),
   * the composer, an object asking Brain, a queued turn. A turn sent before the person
   * chose where models run is held behind the question and runs once they answer.
   */
  modeGate: Pick<InferenceModeGate, 'request'>;
  modelSelection: ChatModelSelection;
  /** The composer's Effort and Thinking for this session. */
  runShaping: { effort: BrainEffort; thinking: boolean };
  /** The shared failover selector (`useBrainPanelModels`), the web chat's own: the canvas's hand-off rungs hand off through it. */
  pickFallbackModel?: (tried: readonly string[]) => string | undefined;
  /** The window fit's sources, from the SAME failover wiring (`useBrainFailoverWiring`) - read once, not recomputed here. */
  windowSources?: RunWindowSources;
  prompt: string;
  resolvedScopeMode: 'frame' | 'selection' | 'canvas' | 'connected';
  scopedNodeIds: Set<string>;
  scopedNodes: CanvasObject[];
  sessionMode: 'chat' | 'work';
  setAcceptedProposalIds: Dispatch<SetStateAction<Set<string>>>;
  setActiveAgentIds: Dispatch<SetStateAction<Set<string>>>;
  setAutoApplyPending: Dispatch<SetStateAction<boolean>>;
  setGuestLimit: Dispatch<SetStateAction<GuestLimitRefusal | null>>;
  /** The board's live no-model refusal (`modelRefusal.ts`) — set by a refused turn, cleared by the next. */
  setModelRefusal: Dispatch<SetStateAction<CanvasModelRefusal | null>>;
  setPrompt: Dispatch<SetStateAction<string>>;
  setProposedChanges: Dispatch<SetStateAction<ProposedCanvasChange[]>>;
  stage: CanvasProposalStage;
  t: ReturnType<typeof useTranslations<'creationCanvas'>>;
  timeline: CanvasTimelineMessage[];
  title: string;
  turnToolCallsRef: RefObject<Set<string>>;
}

/**
 * What the hook reads from the board, its history and the session (contexts) and hands the turn runner and the settle step as
 * plain values — the shape those two modules take their `Pick<…>` from. Not an input of the hook.
 */
export interface CanvasTurnBoardReads {
  edges: Edge[];
  journalRef: RefObject<CanvasJournal>;
  nodes: CanvasObject[];
  persistence: 'local' | 'server';
  requireAccount: (action: string, title: string, description: string) => void;
  sessionId: string;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  setNodes: Dispatch<SetStateAction<CanvasObject[]>>;
  setNotice: (text: string) => void;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  setSelectedIds: Dispatch<SetStateAction<string[]>>;
}

/** The whole working set of one turn: the hook's inputs plus what it reads from context. */
export type CanvasTurnDeps = UseCanvasBrainTurnDeps & CanvasTurnBoardReads;

export function useCanvasBrainTurn({ canvasActions }: Pick<UseCanvasBrainTurnDeps, 'canvasActions'>) {
  // Everything else is read from its provider; the turn runner is handed the values as plain ones below.
  const { appendTimeline, stage } = useCanvasSync();
  const { currentUserId, members } = useCanvasRoom();
  const { effectiveSelectedIds, evermindProjectId, resolvedScopeMode, scopedNodeIds, scopedNodes } = useCanvasLensScope();
  const { memoryEnabled, runShapingControls, pickFallbackModel, windowSources } = useCanvasComposerRuntime();
  const { runShaping } = runShapingControls;
  const { autoApplyRef, inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, initialPromptSubmittedRef, turnToolCallsRef } = useCanvasRefsSlice();
  const { canvasNotices, t } = useCanvasI18nSlice();
  const { describeTurnError, modeGate, setActiveAgentIds, setGuestLimit, setModelRefusal } = useCanvasTurnSlice();
  const { modelSelection } = useCanvasModelSlice();
  const { prompt, setPrompt } = useCanvasPromptSlice();
  const { title } = useCanvasViewSlice();
  const { sessionMode, setAcceptedProposalIds, setAutoApplyPending, setProposedChanges } = useSessionProposalsSlice();
  const { timeline } = useSessionTimelineSlice();
  const { nodes, setNodes, edges, setEdges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { journalRef } = useCanvasActionHistory();
  const { sessionId, persistence, requireAccount } = useCanvasSessionFacts();
  // The app's own agents talk in this chat: their messages are timeline rows under their names.
  useWorkforceChat(sessionId, { appendTimeline, t });
  // The session's run cell is claimed by the first shared run of a turn; this covers the stretch before it (the canonical group turn).
  const turnInFlightRef = useRef(false);
  const runTurn = useCallback((promptOverride?: string) => {
    const requestText = (promptOverride ?? prompt).trim();
    const runKey = canvasRunKey(sessionId);
    // The run store is the truth about whether a turn is in flight (`thinking` trails it
    // by a render): a second start would be refused by the store anyway, but only after
    // this turn had already written its request into the transcript.
    if (!requestText || isRunning(runKey) || turnInFlightRef.current) return;
    // A tenant board with no tenant token cannot run a turn: the request would leave
    // without an Authorization header and come back 401 "Missing or malformed
    // Authorization header" — which is exactly what one signed-in user's diagnostics
    // recorded (session bf886fc1), on a board that had been working minutes earlier.
    // The token store is the value the transport authorizes with, so asking it here
    // predicts the call exactly; the answer is the same account prompt every other
    // tenant action raises, in the viewer's language, instead of a raw auth error
    // written into the transcript and filed as a support ticket.
    if (persistence === 'server' && !getStoredTenantToken()) {
      requireAccount('brain_turn', t('gateBrainTurnTitle'), t('gateBrainTurnBody'));
      return;
    }
    /**
     * Only a turn the user just typed empties the composer. A replay, a queued turn
     * flushing, or an object-initiated request carries its own text — clearing on
     * those wipes whatever the user is typing RIGHT NOW, which is exactly what the
     * composer staying live while a run streams makes possible.
     */
    const clearComposer = () => { if (promptOverride === undefined) setPrompt(''); };
    // ONE reader of the contract marker, shared with the tool's recovery path —
    // the prompt's `Execution contract <id>:` was written by
    // `executiveCanvasPrompt`, so this scan and that writer are two halves of
    // one fact and must not each carry their own copy of the string.
    const executiveUseCase = executiveUseCaseFromPrompt(requestText);
    // Published for the duration of the turn so the tool can fall back to it.
    inFlightUseCaseIdRef.current = executiveUseCase?.id ?? null;
    const turnScope = beginCanvasTurn({ inFlightRequestRef, turnScopeRef }, requestText);
    const executiveWorkflow = executiveUseCase ? cSuiteCanvasWorkflow(executiveUseCase) : null;
    trackActivity('creation_prompt_submitted', { sessionId, metadata: { clientSurface: canvasSurface(), scope: resolvedScopeMode, objectKinds: [...new Set(scopedNodes.map((node) => node.data.kind))], ...(executiveUseCase ? { useCaseId: executiveUseCase.id } : {}) } });
    // THE turn: a sequence of shared runs (`startRun`, PRD 51) on the session's key - single-flight,
    // outliving whichever placement started it, stopped by `stopRun`, and asking for approvals through
    // the gate the surface's ToolConfirmBar answers.
    //
    // The optimistic bubble opens NOW — the instant the turn is accepted — and the run's
    // start (`beginRun`, which the store runs inside its claim) closes it the moment the
    // turn's own row is appended below. Every path that accepted the turn reaches here,
    // so there is nothing earlier to unwind.
    setPendingRunTurn(runKey, { text: requestText });
    turnInFlightRef.current = true;
    void (async () => {
      // Set once the turn has its journal span and settle context; a throw before that has neither to close.
      let settle: CanvasTurnSettleContext | null = null;
      // The `try` opens right after the optimistic bubble: ANYTHING between it and the run's start (the transcript write,
      // laying out the board) can throw, and without this the pending bubble stayed up and `turnInFlightRef` stayed true.
      try {
        setNotice(t('noticeBrainEvaluating'));
        // A new turn answers the last refusal's banner, whichever way it was sent.
        setModelRefusal(null);
        const initialMessage = initialPromptSubmittedRef.current ? adoptableInitialMessage(timeline, requestText) : undefined;
        const promptAuthor = persistence === 'server' ? members.find((member) => member.userId === currentUserId) : null;
        const requestMessageId = appendTimeline('user', requestText, { scope: resolvedScopeMode, objectIds: [...scopedNodeIds], authoredBy: { kind: 'human', ref: currentUserId || 'local', name: promptAuthor?.displayName || 'You' } }, initialMessage?.clientMessageId);
        const promptStartedAt = performance.now();
        if (persistence === 'server') void creationSessionsApi.recordOutcome(sessionId, { correlationId: requestMessageId, action: 'prompt.evaluate', phase: 'started', metadata: { scope: resolvedScopeMode, ...(executiveUseCase ? { useCaseId: executiveUseCase.id } : {}) } }).catch((outcomeError) => reportOutcomeFailure(journalRef, outcomeError));
        // A composer submission is a chat interaction, so reveal its Brain object
        // immediately. Waiting for the vendor request to succeed left a blank canvas
        // (and hid useful streaming/failure state) whenever the provider cascade
        // rejected the turn.
        const existingChat = nodes.find((node) => node.data.kind === 'chat');
        const brainId = existingChat?.id ?? crypto.randomUUID();
        if (!existingChat) {
          const brain = { ...newNode('chat', { x: 120, y: 120 }), id: brainId };
          brain.data = { ...brain.data, title: 'Brain', subtitle: requestText };
          setNodes((current) => current.some((node) => node.data.kind === 'chat') ? current : [...current, brain]);
        }
        setSelectedId(brainId);
        setSelectedIds([brainId]);
        stage.reset();
        turnToolCallsRef.current = new Set();
        setNodes((current) => current.map((node) => node.data.kind === 'chat' ? { ...node, data: { ...node.data, trace: [] } } : node));
        setProposedChanges([]);
        const request = requestText;
        // The board as ONE loop of this turn sees it. A function rather than a value,
        // because a turn can run more than one loop — the invited agents first, then the
        // Brain synthesis — and the synthesis must see what the agents just put on the
        // board. Built once from the turn-start `nodes`, it showed the synthesis the
        // board the agents had already changed as if they had not, and the synthesis
        // re-made their objects (session bf886fc1: the same app built twice). Anything
        // added since the turn began is in scope for a later loop whatever the selection
        // was — it is this turn's own work.
        const startIds = new Set(nodes.map((node) => node.id));
        // The elements picked for the composer — in the app's preview ("Select to edit") or by
        // Insights' "Apply in composer" (selector-anchored) — are what a TYPED turn is about;
        // every pick's note rides every loop's view of the board and is spent by this turn. A
        // replay or a queued turn carries its own text and leaves standing picks for the next one.
        const pickNotes = promptOverride === undefined ? previewPicksContext(takePreviewPicks()) : '';
        const pickNote = pickNotes ? `\n\n${pickNotes}` : '';
        const turnSnapshot = (board: readonly CreationFlowNode[]): string => canvasTurnSnapshot(board, stage.edges(), { sessionId, scope: resolvedScopeMode, selectedObjectIds: effectiveSelectedIds, scopedNodeIds, startIds }) + pickNote;
        clearComposer();
        const connectedAgentNodes = turnAgentNodes(requestText, nodes, edges, effectiveSelectedIds, brainId);
        setActiveAgentIds(new Set(connectedAgentNodes.map((agent) => agent.id)));
        // The turn, start to finish — including the SCOPE it ran against, which is
        // the fact that explained the reported "I don't see that file" answer and
        // which nothing was recording.
        const turnDone = journalRef.current.begin(
          'turn', 'brain.turn',
          `scope=${resolvedScopeMode} (${scopedNodes.length}/${nodes.length} objects) · ${request.slice(0, 80)}`,
        );
        const turnSettle: CanvasTurnSettleContext = { appendTimeline, autoApplyRef, brainId, describeTurnError, effectiveSelectedIds, executiveUseCase, executiveWorkflow, journalRef, nodes, persistence, promptStartedAt, request, requestMessageId, resolvedScopeMode, scopedNodeIds, sessionId, setAcceptedProposalIds, setActiveAgentIds, setAutoApplyPending, setEdges, setGuestLimit, setModelRefusal, setNodes, setNotice, setProposedChanges, stage, t, turnDone };
        settle = turnSettle;
        // The board's tail runs as the Brain run's `afterSettle` port: stage or apply what the turn proposed, check the executive contract.
        const settleBrainRun = (settled: BrainRunSettled, state: CanvasTurnState): void => {
          if (settled.kind === 'failed' || settled.kind === 'yielded') return;
          const unverified = settled.aborted ? null : unverifiedCreationClaim(canvasNotices, settled.answer, state.canvasChanged, state.hasTabularData, state.mutationRequested);
          settleCanvasTurnSuccess(turnSettle, settled.answer, { aborted: settled.aborted, unverified });
        };
        await runCanvasGroupTurn({ appendTimeline, autoApplyRef, brainId, canvasActions, canvasNotices, connectedAgentNodes, describeTurnError, evermindProjectId, journalRef, memoryEnabled, modelSelection, runShaping, nodes, persistence, request, requestMessageId, resolvedScopeMode, scopedNodeIds, sessionId, sessionMode, setActiveAgentIds, setNodes, stage, t, timeline, title, turnSnapshot, turnToolCallsRef, settleBrainRun, windowSources, ...(pickFallbackModel ? { pickFallbackModel } : {}) });
      } catch (error) {
        // The canvas narrates its own failure (transcript row, notice, outcome record), so
        // the run settles cleanly rather than repeating it as the cell's error. A throw BEFORE
        // the turn had its settle context is narrated by the notice and the journal instead.
        if (settle) settleCanvasTurnFailure(settle, error);
        else reportTurnSetupFailure({ describeTurnError, journalRef, setActiveAgentIds, setNotice }, error);
        // What was typed goes back in the box, ready to send once there is a connection, unless something else is in it by now.
        if (promptOverride === undefined && needsConnection(error)) setPrompt((current) => (current.trim() ? current : requestText));
      } finally {
        // EVERY `brain.turn` ends ok or failed. The settle paths close it themselves (and
        // the span ignores a second close); this is the floor for a settle that threw
        // part-way, so no turn is ever left reading "never completed".
        (settle as CanvasTurnSettleContext | null)?.turnDone({ ok: false, detail: 'ended without settling' });
        turnInFlightRef.current = false;
        endCanvasTurn({ inFlightRequestRef, turnScopeRef }, turnScope);
        // The run's start (`beginRun`) closes the optimistic bubble; a Stop or a throw BEFORE the run started never reaches it,
        // and "thinking" would stay up for a turn that was given back.
        setPendingRunTurn(runKey, null);
      }
    })();
  }, [prompt, persistence, inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, sessionId, resolvedScopeMode, scopedNodes, setNotice, t, initialPromptSubmittedRef, timeline, members, appendTimeline, scopedNodeIds, currentUserId, nodes, setSelectedId, setSelectedIds, stage, turnToolCallsRef, setNodes, setProposedChanges, edges, effectiveSelectedIds, setActiveAgentIds, journalRef, autoApplyRef, describeTurnError, setAcceptedProposalIds, setAutoApplyPending, setEdges, setGuestLimit, canvasActions, canvasNotices, evermindProjectId, memoryEnabled, modelSelection, runShaping, sessionMode, title, requireAccount, setPrompt, setModelRefusal, windowSources, pickFallbackModel]);
  /**
   * THE canvas turn entry: through the first-run gate, then the turn. Let through at once,
   * it is exactly the turn it always was (this render's `runTurn`). HELD, it runs the
   * NEWEST `runTurn` when the person answers — the board as it is then, not as it was
   * when the turn was asked for.
   */
  const runTurnRef = useLatestRef(runTurn);
  const { request: requestTurn } = modeGate;
  const evaluateCanvas = useCallback((promptOverride?: string) => {
    if (!(promptOverride ?? prompt).trim()) return;
    let held = false;
    requestTurn(() => (held ? runTurnRef.current : runTurn)(promptOverride));
    held = true;
  }, [prompt, requestTurn, runTurn, runTurnRef]);
  return { evaluateCanvas };
}
