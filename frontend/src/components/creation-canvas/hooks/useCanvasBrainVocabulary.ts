/** The Brain's tool vocabulary for this board — the inline actions plus every tool-module family, built once per session/role/locale. */
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { type RefObject, useMemo } from 'react';
import type { CanvasTurnScope } from '@/lib/canvasTurnScope';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasRefsSlice } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { canvasBuildActions, type BoundCanvasBuild } from '@/lib/canvasBuildTools';
import { useConfirmShellCommand } from '@/hooks/useConfirmShellCommand';
import { useRole } from '@/lib/rbac';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import { canvasFounderOpsActions, type CanvasFounderOpsContext } from '@/lib/canvasFounderOpsTools';
import type { CreationNodeData, CreationObjectKind } from '../types';
import { sanitizeCreationObjectPatch } from '../creationObjectRegistry';
import { canvasEquityActions } from '@/lib/canvasEquityTools';
import { canvasHiringPostingActions } from '@/lib/canvasHiringPostingTools';
import { canvasDataRoomActions } from '@/lib/canvasDataRoomTools';
import { canvasDocumentTemplateActions } from '@/lib/canvasDocumentTemplateTools';
import { canvasLegalDocumentActions } from '@/lib/canvasLegalDocumentTools';
import { canvasLegalRecordActions } from '@/lib/canvasLegalRecordTools';
import { canvasSignatureActions } from '@/lib/canvasSignatureTools';
import { canvasSellMotionActions } from '@/lib/canvasSellMotionTools';
import { canvasPromptLibraryActions } from '@/lib/canvasPromptLibraryTools';
import { type CanvasActionLive, createCanvasActionContext } from '../actions/context';
import { canvasInlineActions } from '../actions';
import { canvasToolRequiresAccount } from '@builderforce/creation-canvas-contract';
import type { CanvasProposalStage } from '@/domains/canvas/application/CanvasProposalStage';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { CanvasTextTranslator } from '@/domains/canvas/domain/canvasText';
import type { CanvasSessionAppActions } from './useCanvasSessionApp';
import type { useCanvasConnectedSources } from './useCanvasConnectedSources';
import type { useCanvasDiagramConversion } from './useCanvasDiagramConversion';
import { useLatestRef } from './useLatestRef';
import { useCanvasLensScope, useCanvasSync, useCanvasTourRuntime } from '../canvasRuntimeContext';

/** Whether the session has an app yet. Module-level for the reason `buildActionsFor` gives. */
function hasAppFor(buildsRef: RefObject<BoundCanvasBuild[]>): () => boolean {
  return () => (buildsRef.current ?? []).length > 0;
}

/**
 * The BUILD tools over the session's apps. Module-level, so `buildsRef` is read when a
 * tool RUNS — never while the vocabulary is being built during render.
 */
function buildActionsFor(
  buildsRef: RefObject<BoundCanvasBuild[]>,
  createApp: CanvasSessionAppActions['createApp'],
  appWritten: CanvasSessionAppActions['appWritten'],
  confirmShellCommand: (command: string) => Promise<boolean>,
  durableProjects: boolean,
  turnScopeRef: RefObject<CanvasTurnScope | null>,
): BrainAction[] {
  return canvasBuildActions({
    builds: () => buildsRef.current ?? [],
    createBuild: createApp,
    durableProjects,
    turnScope: () => turnScopeRef.current,
    onFilesChanged: notifyWorkspaceFilesChanged,
    onBuildWritten: appWritten,
    confirmShellCommand,
  });
}

/** See `canvasOpsContext` below. Module-level for the same reason as {@link buildActionsFor}. */
function createCanvasOpsContext({ sessionId, persistence, canEdit, canvasText, stage, nodesRef }: {
  sessionId: string;
  persistence: 'local' | 'server';
  canEdit: boolean;
  canvasText: CanvasTextTranslator;
  stage: CanvasProposalStage;
  nodesRef: RefObject<CanvasObject[]>;
}): CanvasFounderOpsContext {
  return {
    sessionId,
    hasTenant: persistence === 'server',
    canEdit,
    t: canvasText,
    objects: () => {
      return stage.nodes().map((node) => ({
        id: node.id, kind: node.data.kind, title: node.data.title,
        data: node.data as unknown as Record<string, unknown>,
      }));
    },
    addObject: (kind, fields, at) => {
      const node = stage.createObject(kind as CreationObjectKind, at ?? {});
      node.data = { ...node.data, ...sanitizeCreationObjectPatch(kind as CreationObjectKind, fields) } as CreationNodeData;
      stage.addObject(String(fields.title ?? node.data.title), node);
      return { objectId: node.id };
    },
    updateObject: (objectId, patch, label) => {
      const kind = nodesRef.current.find((node) => node.id === objectId)?.data.kind;
      stage.updateObject(label, objectId, sanitizeCreationObjectPatch((kind ?? 'account') as CreationObjectKind, patch));
    },
  };
}

/** Everything is read from the providers (the session and its app, the board, the lens scope, the history's evidence, the translators, the turn refs, the dock); only sibling hooks' results are carried. */
export function useCanvasBrainVocabulary({ buildSocialFeedNode, convertObjectToDiagram, socialAccountGate }: {
  buildSocialFeedNode: ReturnType<typeof useCanvasConnectedSources>['buildSocialFeedNode'];
  convertObjectToDiagram: ReturnType<typeof useCanvasDiagramConversion>['convertObjectToDiagram'];
  socialAccountGate: ReturnType<typeof useCanvasConnectedSources>['socialAccountGate'];
}) {
  const { stage, nodesRef } = useCanvasSync();
  const { sessionApp, effectiveSelectedIds, resolvedScopeMode, scopedNodeIds } = useCanvasLensScope();
  const { buildsRef, createApp, appWritten } = sessionApp;
  const { localizedTourDefaults } = useCanvasTourRuntime();
  const { nodes } = useCanvasGraph();
  const { layoutViewportRef } = useCanvasFlowRefs();
  const { sessionId, persistence, canEdit, requireAccount } = useCanvasSessionFacts();
  // The WORKSPACE role, so a tool whose write needs one (a corpus import) refuses up front; undefined outside an AuthProvider.
  const tenantRole = useRole();
  const { openAccountGate } = useCanvasSessionControls();
  const { recentJournalEvidence } = useCanvasActionHistory();
  const { canvasText, fmt, t, tSocial } = useCanvasI18nSlice();
  const { inFlightUseCaseIdRef, inFlightRequestRef, turnScopeRef, turnToolCallsRef } = useCanvasRefsSlice();
  const { setDockPanel } = useSessionDockSlice();
  /**
   * The BUILD vocabulary — creating and editing the code behind a Builder object.
   *
   * The apps are the session's (`useCanvasSessionApp`): `buildsRef` is read by the tools at
   * call time, so adding an object to the board never re-registers them, and `createApp`
   * gives a guest board a browser-held workspace instead of refusing.
   */
  const confirmShellCommand = useConfirmShellCommand();
  const canvasBuildActionList = useMemo<BrainAction[]>(() =>
    buildActionsFor(buildsRef, createApp, appWritten, confirmShellCommand, persistence === 'server', turnScopeRef),
  [appWritten, buildsRef, confirmShellCommand, createApp, persistence, turnScopeRef]);

  /**
   * The context every board-mutation AI tool GROUP shares — founder-ops, legal
   * documents, and the generic e-signature tool all stage proposals against the
   * SAME board through the SAME three primitives (read objects, stage an add, stage
   * an update), so they read one context rather than three copies of the same three
   * closures. `CanvasFounderOpsContext` is generic enough for all three; a second,
   * near-identical interface would be exactly the duplication this consolidation
   * exists to avoid.
   *
   * Staged as PROPOSALS like every other authoring tool (unlike the build tools
   * above, which commit): nothing here provisions a durable resource that a
   * rejected proposal would orphan. `canvas_move_deal` is the exception worth
   * naming — it writes a real deal — but the write it performs is in the CRM and
   * is the user's stated intent; what gets staged is the board's redraw of it.
   */
  const canvasOpsContext = useMemo(() => createCanvasOpsContext({ sessionId, persistence, canEdit, canvasText, stage, nodesRef }), [canEdit, canvasText, nodesRef, persistence, sessionId, stage]);

  const canvasFounderOpsActionList = useMemo<BrainAction[]>(() => canvasFounderOpsActions(canvasOpsContext), [canvasOpsContext]);
  /** Ownership — fold the cap table, record a grant or a convertible, append a ledger
   *  event, model a round. See `canvasEquityTools.ts` for why there is deliberately no
   *  tool that WRITES a cap table. */
  const canvasEquityActionList = useMemo<BrainAction[]>(() => canvasEquityActions(canvasOpsContext), [canvasOpsContext]);
  /** The requisition, bound to its real `job_postings` row so `applicantCount` is a
   *  COUNT and not a typed number (FO-B3). See `canvasHiringPostingTools.ts` for why one
   *  tool covers both directions, and why it will not resolve a card by title. */
  const canvasHiringPostingActionList = useMemo<BrainAction[]>(() => canvasHiringPostingActions(canvasOpsContext), [canvasOpsContext]);
  /** The secure legal-document vocabulary — share, revoke, request signature, sync.
   *  See `canvasLegalDocumentTools.ts` for why these are dedicated tools rather than
   *  routed through `canvas_invoke_object_action`. */
  /** The data room, actually sent — sync it, share it with one named firm behind an
   *  NDA, revoke that firm's access. The three columns `data_rooms` has always carried
   *  and nothing ever read (FO-E2). */
  const canvasDataRoomActionList = useMemo<BrainAction[]>(() => canvasDataRoomActions(canvasOpsContext), [canvasOpsContext]);
  /** The founders' agreement and its siblings, drafted from the ONE template registry
   *  onto a `contract` card — then signed through the signature tool that already
   *  existed, so there is no second signature path (FO-D5). */
  const canvasDocumentTemplateActionList = useMemo<BrainAction[]>(() => canvasDocumentTemplateActions(canvasOpsContext), [canvasOpsContext]);
  const canvasLegalDocumentActionList = useMemo<BrainAction[]>(() => canvasLegalDocumentActions(canvasOpsContext), [canvasOpsContext]);
  /** The legal seat's own RECORDS — the entity, the IP asset, the matter — projected
   *  onto the board from `getEntityRows('legal', …)`. See `canvasLegalRecordTools.ts`
   *  for why one tool covers three kinds and why none of it is gated. */
  const canvasLegalRecordActionList = useMemo<BrainAction[]>(() => canvasLegalRecordActions(canvasOpsContext), [canvasOpsContext]);
  /** The generic e-signature request for authored (non-file) objects — closes the
   *  `contract.sign` gap; see `canvasSignatureTools.ts`. */
  const canvasSignatureActionList = useMemo<BrainAction[]>(() => canvasSignatureActions(canvasOpsContext), [canvasOpsContext]);
  /** The commercial half of the motion — share a board or a card with a prospect, read
   *  what they did with it, price a quote, read a call, assemble a trust packet, provision
   *  a trial, hand the board off, and drive a cadence. See `canvasSellMotionTools.ts` for
   *  why none of them can accept a quote. */
  const canvasSellMotionActionList = useMemo<BrainAction[]>(() => canvasSellMotionActions(canvasOpsContext), [canvasOpsContext]);
  /** Prompt iteration — read a library prompt with its versions, save the next one. See `canvasPromptLibraryTools.ts`. */
  const canvasPromptLibraryActionList = useMemo<BrainAction[]>(() => canvasPromptLibraryActions(canvasOpsContext), [canvasOpsContext]);

  /**
   * The inline Brain vocabulary — see `actions/context.ts`. `actionLiveRef` is refreshed
   * after every commit (`useLatestRef`, not a render-time write), so a tool reads the board as it is when it RUNS; `actionContext`, and
   * with it every tool, is rebuilt only when the session, role or locale changes. Before
   * this the vocabulary was one memo that depended on `nodes`, the scope and a function
   * re-created every render, so all of it was rebuilt on every render.
   */
  const hasApp = useMemo(() => hasAppFor(buildsRef), [buildsRef]);
  const actionLiveRef = useLatestRef<CanvasActionLive>({
    nodes, scopedNodeIds, resolvedScopeMode, effectiveSelectedIds,
    requireAccount, openAccountGate, socialAccountGate, buildSocialFeedNode, convertObjectToDiagram, localizedTourDefaults, recentJournalEvidence,
    hasApp,
  });
  const actionContext = useMemo(() => createCanvasActionContext({
    sessionId, persistence, canEdit, tenantRole, t, tSocial, fmt, stage, setDockPanel, inFlightRequestRef, turnScopeRef, layoutViewportRef, inFlightUseCaseIdRef, turnToolCallsRef,
  }, actionLiveRef), [actionLiveRef, canEdit, tenantRole, fmt, inFlightUseCaseIdRef, layoutViewportRef, persistence, inFlightRequestRef, turnScopeRef, sessionId, setDockPanel, stage, t, tSocial, turnToolCallsRef]);
  const { appActions } = useContributedSurfaceActions();
  const canvasActions = useMemo<BrainAction[]>(() => ([...canvasInlineActions(actionContext), ...canvasBuildActionList, ...canvasFounderOpsActionList, ...canvasEquityActionList, ...canvasHiringPostingActionList, ...canvasDataRoomActionList, ...canvasDocumentTemplateActionList, ...canvasLegalDocumentActionList, ...canvasLegalRecordActionList, ...canvasSignatureActionList, ...canvasSellMotionActionList, ...canvasPromptLibraryActionList, ...(canEdit && persistence === 'server' ? appActions ?? [] : [])].filter((action) => persistence === 'server' || !canvasToolRequiresAccount(action.name))),
  [actionContext, appActions, canEdit, canvasBuildActionList, canvasFounderOpsActionList, canvasEquityActionList, canvasHiringPostingActionList, canvasDataRoomActionList, canvasDocumentTemplateActionList, canvasLegalDocumentActionList, canvasLegalRecordActionList, canvasSignatureActionList, canvasSellMotionActionList, canvasPromptLibraryActionList, persistence]);
  return { canvasActions };
}
