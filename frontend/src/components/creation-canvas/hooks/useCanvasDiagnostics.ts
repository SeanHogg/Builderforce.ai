/** Canvas diagnostics and outcome metrics. */
import { type Dispatch, type RefObject, type SetStateAction, useCallback } from 'react';
import { canvasDiagnosticsSection } from '@/lib/canvasDiagnosticsSection';
import { composeCanvasReport } from '@/lib/canvasReportCompose';
import { buildEvidenceLabelsFrom } from '@/lib/canvasBuildEvidenceSection';
import { readCanvasBuildEvidence } from '@/lib/canvasBuildEvidence';
import { captureDiagnosticsContext } from '@/lib/diagnosticsCapture';
import { APP_VERSION, fetchApiVersion } from '@/lib/appVersions';
import { getStoredTenant, getStoredUser } from '@/lib/auth';
import { fetchConsumptionSnapshot } from '@/lib/useConsumption';
import { type CreationOutcomeMetrics, type CreationSessionInvitation, creationSessionsApi, type CreationSessionSummary } from '@/lib/builderforceApi';
import { buildProofJourneyDiagnosticsReport } from '@/lib/proofJourneyDiagnostics';
import { copyTextToClipboard } from '@/lib/useCopyToClipboard';
import { faultMessage } from '@/lib/apiClient';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { Edge } from '@xyflow/react';
import type { ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import {
  chatDiagnosticsSection,
  gatherChatDiagnostics,
  getMcpToolStatus,
  type BrainAction,
  type ChatDiagnosticsModelSurface,
  type FailoverPolicy,
  type UseBrainConversation,
} from '@seanhogg/builderforce-brain-embedded';
import type { CanvasJournal } from '@/lib/canvasActionJournal';
import type { ToastApi } from '@/components/ToastProvider';
import { useTranslations } from 'next-intl';

export interface UseCanvasDiagnosticsDeps {
  allMembers: { userId: string; role: CreationSessionSummary['role']; displayName: string | null; avatarUrl?: string | null; lastSeenAt?: string; viewport?: Record<string, unknown>; cursor?: { x?: number; y?: number; } | null; selection?: string[]; typing?: boolean; watchState?: 'all' | 'mentions' | 'muted'; followingUserId?: string | null; }[];
  canvasActions: BrainAction<unknown, unknown>[];
  /** The canvas session's shared Brain conversation (`useBrainConversation(runKey = sessionId)`):
   *  its messages, trace and `buildTriageReport` are the shared report's inputs. */
  conv: Pick<UseBrainConversation, 'messages' | 'trace' | 'buildTriageReport'>;
  /** The funding failover policy in force; the shared report states it. */
  failoverPolicy?: FailoverPolicy;
  /** The model surface the pickers already loaded — reused, never re-fetched. */
  modelSurface?: ChatDiagnosticsModelSurface | null;
  currentGraphRef: RefObject<string>;
  edges: Edge[];
  effectiveSelectedIds: string[];
  journalRef: RefObject<CanvasJournal>;
  lastSavedGraphRef: RefObject<string>;
  nodes: CanvasObject[];
  pendingInvitations: CreationSessionInvitation[];
  persistence: 'local' | 'server';
  proposedChanges: ProposedCanvasChange[];
  realtimeState: 'local' | 'connecting' | 'online' | 'reconnecting' | 'offline';
  resolvedScopeMode: 'frame' | 'selection' | 'canvas' | 'connected';
  revisionRef: RefObject<number>;
  saveInFlightRef: RefObject<boolean>;
  scopedNodes: CanvasObject[];
  sessionId: string;
  sessionMode: 'chat' | 'work';
  sessionRole: 'viewer' | 'commenter' | 'editor' | 'runner' | 'owner';
  setDiagnosticsOpen: Dispatch<SetStateAction<boolean>>;
  setHistoryOpen: Dispatch<SetStateAction<boolean>>;
  setOutcomeMetrics: Dispatch<SetStateAction<CreationOutcomeMetrics | null>>;
  setOutcomeMetricsError: Dispatch<SetStateAction<string | null>>;
  setOutcomeMetricsLoading: Dispatch<SetStateAction<boolean>>;
  setOutcomeMetricsOpen: Dispatch<SetStateAction<boolean>>;
  t: ReturnType<typeof useTranslations<'creationCanvas'>>;
  thinking: boolean;
  title: string;
  toast: ToastApi;
  undoStackRef: RefObject<string[]>;
}

export function useCanvasDiagnostics({ allMembers, canvasActions, conv, currentGraphRef, edges, effectiveSelectedIds, failoverPolicy, journalRef, lastSavedGraphRef, modelSurface, nodes, pendingInvitations, persistence, proposedChanges, realtimeState, resolvedScopeMode, revisionRef, saveInFlightRef, scopedNodes, sessionId, sessionMode, sessionRole, setDiagnosticsOpen, setHistoryOpen, setOutcomeMetrics, setOutcomeMetricsError, setOutcomeMetricsLoading, setOutcomeMetricsOpen, t, thinking, title, toast, undoStackRef }: UseCanvasDiagnosticsDeps) {
  // The build-evidence block's words: `raw`, so the `{count}`-style placeholders reach the builder to fill.
  const evidenceText = useTranslations('buildEvidenceReport');
  /**
   * ONE report (PRD 51): the same shared builders the web chat's capture uses —
   * `gatherChatDiagnostics` → `formatChatDiagnostics`, then the conversation's
   * `buildTriageReport` (verdict, run summary, trace, transcript, keyed by the canvas
   * session) — with the canvas facts appended as ONE surface section.
   */
  const buildDiagnostics = useCallback(async () => {
    const tenant = getStoredTenant();
    const user = getStoredUser();
    const mcp = getMcpToolStatus();
    const diagnostics = await gatherChatDiagnostics({
      surface: 'Canvas',
      chatId: null,
      chatTitle: title,
      mode: sessionMode,
      tenantId: tenant?.id ?? null,
      userId: user?.id ?? null,
      role: tenant?.role ?? null,
      messages: conv.messages,
      historyLocation: typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname} (Canvas session ${sessionId})`
        : null,
      tools: { count: canvasActions.length, error: mcp.error, loading: mcp.loading },
      trace: conv.trace,
      ...(failoverPolicy ? { failoverPolicy } : {}),
      ...(modelSurface ? { modelSurface } : {}),
      uiVersion: APP_VERSION,
      readPlan: () => fetchConsumptionSnapshot(),
      readApiVersion: () => fetchApiVersion(),
    });
    const section = canvasDiagnosticsSection({
      sessionId, title, persistence, role: sessionRole, revision: revisionRef.current, realtimeState,
      // Objects are passed WHOLE: the section decides which fields explain whether
      // an object can act, so every caller reports the same evidence.
      objects: nodes.map((node) => ({ id: node.id, data: node.data as Record<string, unknown> })),
      connectionCount: edges.length,
      selectedObjectIds: effectiveSelectedIds,
      hiddenObjectCount: nodes.filter((node) => node.data.placementHidden === true).length,
      lockedObjectCount: nodes.filter((node) => node.data.placementLocked === true).length,
      redactedObjectCount: nodes.filter((node) => node.data.redacted === true).length,
      canonicalResourceCount: nodes.filter((node) => !!node.data.resourceId).length,
      memberCount: persistence === 'local' ? 1 : allMembers.length,
      pendingInvitationCount: pendingInvitations.length,
      unsavedChanges: currentGraphRef.current !== lastSavedGraphRef.current,
      saveInFlight: saveInFlightRef.current,
      undoDepth: undoStackRef.current.length,
      brain: { scope: resolvedScopeMode, thinking, proposedChangeCount: proposedChanges.length, actionCount: canvasActions.length },
      // What the person and the agent DID, with durations.
      actions: journalRef.current.entries(),
      // How much of the board the last turn could actually see.
      scopedObjectCount: scopedNodes.length,
      buildEvidence: readCanvasBuildEvidence(),
      buildEvidenceLabels: buildEvidenceLabelsFrom((key) => String(evidenceText.raw(key))),
    });
    return composeCanvasReport({
      chat: chatDiagnosticsSection(diagnostics),
      triage: conv.buildTriageReport('Canvas Brain', 'Canvas'),
      canvasLines: section,
    });
  }, [allMembers.length, canvasActions, conv, currentGraphRef, edges.length, effectiveSelectedIds, evidenceText, failoverPolicy, journalRef, lastSavedGraphRef, modelSurface, nodes, pendingInvitations.length, persistence, proposedChanges.length, realtimeState, resolvedScopeMode, revisionRef, saveInFlightRef, scopedNodes.length, sessionId, sessionMode, sessionRole, thinking, title, undoStackRef]);

  /**
   * Unlike `buildDiagnostics` above (all in-memory canvas state), this reads
   * the server's ledger for the session — fetched fresh on click, per
   * `CopyButton`'s `getText` contract, since a paste should reflect the latest
   * proof outcomes rather than whatever was true when the panel opened.
   */
  const buildProofJourneyDiagnostics = useCallback(async () => {
    const [journey, context] = await Promise.all([
      creationSessionsApi.proofJourney(sessionId),
      captureDiagnosticsContext(),
    ]);
    return buildProofJourneyDiagnosticsReport(journey, context);
  }, [sessionId]);

  /**
   * The diagnostics control does the whole job in one click: the report is on the
   * clipboard (ready to paste into a bug report) before the panel finishes opening,
   * so nobody has to find a second "Copy" button to report what they are looking at.
   *
   * Assembling the report is a real operation — it reads the board, the transcript and
   * the build stamp — so it can fail, and a failure used to be swallowed whole: the
   * rejection escaped into `void`, no toast was raised, and the click looked like a
   * button that was never wired up. The one control people reach for when something is
   * already wrong is the last one allowed to fail silently, so a throw is reported as
   * itself and the panel stays open with the state that is on screen.
   */
  const openDiagnostics = useCallback(async () => {
    setDiagnosticsOpen(true);
    setHistoryOpen(false);
    setOutcomeMetricsOpen(false);
    let report: string;
    try {
      report = await buildDiagnostics();
    } catch (error) {
      toast.error(t('diagnosticsBuildFailed', { reason: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (await copyTextToClipboard(report)) toast.success(t('diagnosticsCopied'));
    else toast.error(t('diagnosticsCopyFailed'));
  }, [buildDiagnostics, setDiagnosticsOpen, setHistoryOpen, setOutcomeMetricsOpen, t, toast]);

  const openOutcomeMetrics = useCallback(() => {
    setOutcomeMetricsOpen(true);
    setOutcomeMetricsError(null);
    if (persistence === 'local') return;
    setOutcomeMetricsLoading(true);
    void creationSessionsApi.outcomeMetrics(sessionId)
      .then(setOutcomeMetrics)
      .catch((error) => setOutcomeMetricsError(faultMessage(error, t('noticeOutcomeMetricsFailed'))))
      .finally(() => setOutcomeMetricsLoading(false));
  }, [persistence, sessionId, setOutcomeMetrics, setOutcomeMetricsError, setOutcomeMetricsLoading, setOutcomeMetricsOpen, t]);
  return { openOutcomeMetrics, openDiagnostics, buildDiagnostics, buildProofJourneyDiagnostics };
}
