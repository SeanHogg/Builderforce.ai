/** Canvas diagnostics and outcome metrics. */
import { useCallback } from 'react';
import { canvasDiagnosticsSection } from '@/lib/canvasDiagnosticsSection';
import { composeCanvasReport } from '@/lib/canvasReportCompose';
import { buildEvidenceLabelsFrom } from '@/lib/canvasBuildEvidenceSection';
import { readCanvasBuildEvidence } from '@/lib/canvasBuildEvidence';
import { readAllConsoleEntries } from '@/lib/previewConsole';
import { captureDiagnosticsContext } from '@/lib/diagnosticsCapture';
import { APP_BUILD_ID } from '@/lib/buildVersion';
import { captureRunDiagnostics } from '@/lib/brain/captureDiagnostics';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import { APP_VERSION, fetchApiVersion } from '@/lib/appVersions';
import { getStoredTenant, getStoredUser } from '@/lib/auth';
import { fetchConsumptionSnapshot } from '@/lib/useConsumption';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { buildProofJourneyDiagnosticsReport } from '@/lib/proofJourneyDiagnostics';
import { copyTextToClipboard } from '@/lib/useCopyToClipboard';
import { faultMessage } from '@/lib/apiClient';
import {
  chatDiagnosticsSection,
  gatherChatDiagnostics,
  getMcpToolStatus,
  type BrainAction,
} from '@seanhogg/builderforce-brain-embedded';
import { useCanvasGraph, useCanvasI18nSlice, useCanvasRefsSlice, useCanvasTurnSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionMetricsSlice, useSessionProposalsSlice } from '../chrome/canvasSessionSlices';
import { useCanvasComposerRuntime, useCanvasLensScope, useCanvasRoom } from '../canvasRuntimeContext';
import { useTranslations } from 'next-intl';

/** `canvasActions` is the Brain vocabulary hook's result; everything else is read from the providers. */
export function useCanvasDiagnostics({ canvasActions }: { canvasActions: BrainAction<unknown, unknown>[] }) {
  const { nodes, edges } = useCanvasGraph();
  const { readHistory } = useCanvasActionHistory();
  const { sessionId, persistence, role: sessionRole } = useCanvasSessionFacts();
  const { allMembers, awaitingServer, pendingInvitations, realtimeState } = useCanvasRoom();
  const { effectiveSelectedIds, resolvedScopeMode, scopedNodes } = useCanvasLensScope();
  const { canvasConversation: conv, canvasModelSurface: modelSurface, failoverPolicy } = useCanvasComposerRuntime();
  const { revisionRef, lastSavedGraphRef, currentGraphRef, saveInFlightRef } = useCanvasRefsSlice();
  const { t, toast } = useCanvasI18nSlice();
  const { thinking } = useCanvasTurnSlice();
  const { title } = useCanvasViewSlice();
  const { setOutcomeMetricsOpen, setOutcomeMetrics, setOutcomeMetricsLoading, setOutcomeMetricsError } = useSessionMetricsSlice();
  const { proposedChanges, sessionMode } = useSessionProposalsSlice();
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
      uiBuildId: APP_BUILD_ID,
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
      // The undo depth, and what the person and the agent DID, with durations.
      ...readHistory(),
      brain: { scope: resolvedScopeMode, thinking, proposedChangeCount: proposedChanges.length, actionCount: canvasActions.length },
      // How much of the board the last turn could actually see.
      scopedObjectCount: scopedNodes.length,
      buildEvidence: readCanvasBuildEvidence(),
      buildEvidenceLabels: buildEvidenceLabelsFrom((key) => String(evidenceText.raw(key))),
      // What the running app printed — the bottom panel's Console tab — so the one report carries it too.
      previewConsole: readAllConsoleEntries(),
    });
    const report = composeCanvasReport({
      chat: chatDiagnosticsSection(diagnostics),
      triage: conv.buildTriageReport('Canvas Brain', 'Canvas'),
      canvasLines: section,
    });
    const block = captureRunDiagnostics({
      diagnostics, runKey: canvasRunKey(sessionId), owner: 'Canvas Brain',
      trace: conv.trace, messages: conv.messages, running: conv.sending,
    });
    return `${report}\n\n${block}`;
  }, [allMembers.length, canvasActions, conv, currentGraphRef, edges.length, effectiveSelectedIds, evidenceText, failoverPolicy, lastSavedGraphRef, modelSurface, nodes, pendingInvitations.length, persistence, proposedChanges.length, readHistory, realtimeState, resolvedScopeMode, revisionRef, saveInFlightRef, scopedNodes.length, sessionId, sessionMode, sessionRole, thinking, title]);

  /**
   * Unlike `buildDiagnostics` above (all in-memory canvas state), this reads
   * the server's ledger for the session — fetched fresh on click, per
   * `CopyButton`'s `getText` contract, since a paste should reflect the latest
   * proof outcomes rather than whatever was true when the panel opened. The
   * button is there only once the server holds the session.
   */
  const buildProofJourneyDiagnostics = useCallback(async () => {
    const [journey, context] = await Promise.all([
      creationSessionsApi.proofJourney(sessionId),
      captureDiagnosticsContext(),
    ]);
    return buildProofJourneyDiagnosticsReport(journey, context);
  }, [sessionId]);

  /**
   * "Copy diagnostics" in the Brain panel's ••• menu: the ONE report on the clipboard in
   * one click, ready to paste into a bug report — the action the VS Code chat offers in
   * its composer's options menu. The canvas composer has no options menu, so on the canvas
   * the panel menu is its only home. (It used to also open a "Canvas diagnostics" popover
   * from the session bar, a second diagnostics that is gone.)
   *
   * Assembling the report is a real operation — it reads the board, the transcript and
   * the build stamp — so it can fail, and a failure used to be swallowed whole: the
   * rejection escaped into `void`, no toast was raised, and the click looked like a
   * control that was never wired up. The one control people reach for when something is
   * already wrong is the last one allowed to fail silently, so a throw is reported as itself.
   */
  const copyDiagnostics = useCallback(async () => {
    let report: string;
    try {
      report = await buildDiagnostics();
    } catch (error) {
      toast.error(t('diagnosticsBuildFailed', { reason: error instanceof Error ? error.message : String(error) }));
      return;
    }
    if (await copyTextToClipboard(report)) toast.success(t('diagnosticsCopied'));
    else toast.error(t('diagnosticsCopyFailed'));
  }, [buildDiagnostics, t, toast]);

  const openOutcomeMetrics = useCallback(() => {
    setOutcomeMetricsOpen(true);
    setOutcomeMetricsError(null);
    // While the server does not hold the session the panel says why, and opens it again once it does.
    if (persistence === 'local' || awaitingServer) return;
    setOutcomeMetricsLoading(true);
    void creationSessionsApi.outcomeMetrics(sessionId)
      .then(setOutcomeMetrics)
      .catch((error) => setOutcomeMetricsError(faultMessage(error, t('noticeOutcomeMetricsFailed'))))
      .finally(() => setOutcomeMetricsLoading(false));
  }, [awaitingServer, persistence, sessionId, setOutcomeMetrics, setOutcomeMetricsError, setOutcomeMetricsLoading, setOutcomeMetricsOpen, t]);
  return { openOutcomeMetrics, copyDiagnostics, buildDiagnostics, buildProofJourneyDiagnostics };
}
