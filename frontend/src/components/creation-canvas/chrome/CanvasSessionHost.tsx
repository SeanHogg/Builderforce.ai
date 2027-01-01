import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import type { CreationSessionSummary } from '@/lib/builderforceApi';
import { canEditSession } from '@/lib/creationSessionTypes';
import { NEW_CHAT_MODE, type ChatMode } from '@/lib/brain';
import { canvasLensDefinition, canvasLensSessionPath, type CanvasLens } from '@/lib/canvasLens';
import { cancelStartsOf } from '@/lib/sessionAgents/tabRuns';
import { useCanvasNoticeWriters, useCanvasPromptSlice } from '../canvasBoardSlices';
import { DEFAULT_BRAIN_DOCK_PREFERENCES } from '../brainDockPreferences';
import type { AccountGate, CanvasTimelineMessage } from '../canvasBoardTypes';
import { useSessionBoardState } from '../sessionBoardWriters';
import { useCanvasAccountGate } from '../hooks/useCanvasAccountGate';
import { useCanvasDockPanel } from '../hooks/useCanvasDockPanel';
import { useCanvasSessionPanelsState } from '../hooks/useCanvasSessionPanelsState';
import { CanvasSessionControlsProvider, CanvasSessionProvider, CanvasSessionStateProvider, type CanvasSessionControls, type CanvasSessionFacts } from './canvasSessionContext';

/**
 * The session-scoped state: the panels, the timeline, the Brain dock, the proposals under review. Owned by the host, so every
 * reader sees the one instance (the `canvasSessionSlices` hooks). What the viewer's role allows and the account gate are the host's too, below.
 */
function useSessionState({ sessionId, persistence, prompt }: { sessionId: string; persistence: 'local' | 'server'; prompt: string }) {
  /**
   * Where the presentation is standing, as an INDEX rather than a node id: a collaborator deleting the frame you are on mid-presentation
   * leaves an index landing on the frame that took its place, where an id would point at nothing. `presentationStepAt` clamps.
   */
  const [presentStep, setPresentStep] = useState(0);
  const panels = useCanvasSessionPanelsState();
  const [timeline, setTimeline, setTimelineOnScreen] = useSessionBoardState<CanvasTimelineMessage[]>(sessionId, persistence, 'timeline', []);
  const dock = useCanvasDockPanel();
  const [fullscreen, setFullscreen] = useState(false);
  /** True while the BROWSER is what put us full screen, false for the CSS fallback. */
  const nativeFullscreenRef = useRef(false);
  // ONE Brain surface: which side it is parked on, how wide, and whether the user wants the step list. Read from storage after mount so SSR stays deterministic.
  const [brainDock, setBrainDock] = useState(DEFAULT_BRAIN_DOCK_PREFERENCES);
  const [proposedChanges, setProposedChanges] = useSessionBoardState<ProposedCanvasChange[]>(sessionId, persistence, 'proposedChanges', []);
  const [acceptedProposalIds, setAcceptedProposalIds] = useSessionBoardState<Set<string>>(sessionId, persistence, 'acceptedProposalIds', () => new Set());
  const [autoApply, setAutoApply] = useState(true);
  const [autoApplyPending, setAutoApplyPending] = useSessionBoardState(sessionId, persistence, 'autoApplyPending', false);
  /** Conversation vs execution for this session (0409). Hydrated from the loaded session; `setSessionMode` is the writer that also persists it. */
  const [sessionMode, setSessionMode_] = useState<ChatMode>(NEW_CHAT_MODE);
  const [pendingBrainActions, setPendingBrainActions] = useState<Array<{ objectId: string; action: string }>>([]);
  // Locks are server records. A freshly added node exists in React state before the debounced graph save creates its row, so locking it
  // immediately produces a misleading 404: track the confirmed server ids and start the lease only after persistence succeeds.
  const [persistedObjectIds, setPersistedObjectIds] = useState<Set<string>>(new Set());
  const [datasetRowLimit, setDatasetRowLimit] = useState(500);
  return {
    ...panels,
    dock: { ...dock, brainDock, setBrainDock },
    timeline: { timeline, setTimeline, setTimelineOnScreen, presentStep, setPresentStep },
    display: { fullscreen, setFullscreen, nativeFullscreenRef },
    proposals: {
      proposedChanges, setProposedChanges, acceptedProposalIds, setAcceptedProposalIds, autoApply, setAutoApply, autoApplyPending, setAutoApplyPending, sessionMode,
      setSessionMode_, pendingBrainActions, setPendingBrainActions,
    },
    objects: { persistedObjectIds, setPersistedObjectIds, datasetRowLimit, setDatasetRowLimit, isComposingPrompt: prompt.trim().length > 0 },
  };
}

/** Everything the session state holds — read through the `canvasSessionSlices` hooks. */
export type CanvasSessionState = ReturnType<typeof useSessionState>;

/**
 * Owns WHO AND WHAT THIS SESSION IS — the viewer's role, what it allows, the account gate — and the session's state, and publishes
 * them once, above everything that asks (`useCanvasSessionFacts`, `useCanvasSessionControls`, the slice hooks). It sits under
 * the board provider because the pill (`notify`) and the prompt are the board's.
 */
export function CanvasSessionHost({ sessionId, persistence, lens, children }: { sessionId: string; persistence: 'local' | 'server'; lens: CanvasLens; children: ReactNode }) {
  const t = useTranslations('creationCanvas');
  const { setNotice } = useCanvasNoticeWriters();
  const { prompt } = useCanvasPromptSlice();
  const [role, setRole] = useState<CreationSessionSummary['role']>('owner');
  const [accountGate, setAccountGate] = useState<AccountGate | null>(null);
  const { connectedAccountGate, requireAccount, openAccountGate, hasAccount, claimingDraft, setClaimingDraft } = useCanvasAccountGate({ sessionId, setAccountGate, t });
  const canEdit = persistence === 'local' || canEditSession(role);
  const canRun = persistence === 'local' || role === 'runner' || role === 'owner';
  const boardPath = canvasLensSessionPath(canvasLensDefinition(lens).id, sessionId);
  const facts = useMemo<CanvasSessionFacts>(() => ({ sessionId, persistence, role, canEdit, notify: setNotice, requireAccount, lens, boardPath }), [boardPath, canEdit, lens, persistence, requireAccount, role, sessionId, setNotice]);
  const controls = useMemo<CanvasSessionControls>(
    () => ({ setRole, canRun, accountGate, setAccountGate, connectedAccountGate, openAccountGate, hasAccount, claimingDraft, setClaimingDraft }),
    [accountGate, canRun, claimingDraft, connectedAccountGate, hasAccount, openAccountGate, setClaimingDraft],
  );
  // Re-built when the host renders — i.e. when the state it owns changes — which is exactly when its readers must.
  const state = useSessionState({ sessionId, persistence, prompt });
  // An agent waiting for the app of a board that is gone would wait for nothing.
  useEffect(() => () => cancelStartsOf(sessionId), [sessionId]);
  return <CanvasSessionProvider value={facts}><CanvasSessionControlsProvider value={controls}><CanvasSessionStateProvider value={state}>{children}</CanvasSessionStateProvider></CanvasSessionControlsProvider></CanvasSessionProvider>;
}
