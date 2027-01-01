/**
 * What the object inspector reads from the board it is open on — ONE context, provided
 * once by the canvas, instead of the 74 props the inspector used to be handed at its
 * single call site.
 *
 * Board facts (the objects, the session, the viewer's role) are plain values; every
 * action is the canvas's own handler taking the node id, so the context value is built
 * once per board state and `useInspectorBindings` binds it to the node being inspected.
 * The inspector itself then takes only `{ node }`.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasResumeShare, CreationSessionDetail, CreationSessionSummary } from '@/lib/builderforceApi';
import type { CanvasExportAction } from '@/lib/canvasExports';
import type { BuiltinAgentSurfaceIntent } from '@/lib/team/builtinAgentSurface';
import type { IdeProject } from '@/lib/types';
import { useCanvasActionGroup, useCanvasSites } from '../canvasActionsContext';
import { useCanvasBranchingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasPanelsSlice, useCanvasTurnSlice } from '../canvasBoardSlices';
import { useCanvasRoom, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import type { CreationFlowNode } from '../CreationNode';
import type { CreationNodeData } from '../types';

export type InspectorFocus = 'knowledge' | 'test' | 'evaluation' | 'delivery' | null;

export interface CanvasInspectorValue {
  nodes: CreationFlowNode[];
  edges: Edge[];
  focus: InspectorFocus;
  timeline: CanvasTimelineMessage[];
  brainTrace: BrainTraceEvent[];
  sessionId: string;
  persistence: 'local' | 'server';
  role: CreationSessionSummary['role'];
  editable: boolean;
  members: CreationSessionDetail['members'];
  creatingBuild: boolean;
  /* ── node-scoped: the canvas's handlers, taking the inspected node's id ── */
  updateNodeData: (nodeId: string, patch: Partial<CreationNodeData>) => void;
  updateWebsiteViewport: (nodeId: string, viewport: 'desktop' | 'tablet' | 'mobile') => void;
  runWorkflow: (nodeId: string) => void;
  publishWebsite: (nodeId: string) => void;
  openBuild: (nodeId: string) => void;
  attachBuild: (nodeId: string, ide: IdeProject) => void;
  deleteBuildWorkspace: (nodeId: string) => void;
  buildWebsiteWithCode: (nodeId: string) => void;
  generateVideo: (nodeId: string) => void;
  runCreativeAction: (nodeId: string, action: string) => void;
  openGamePanel: (nodeId: string) => void;
  openPublishPanel: (nodeId: string) => void;
  openReleasesPanel: (nodeId: string) => void;
  unpackWorkflow: (nodeId: string) => void;
  compileWorkflow: (nodeId: string) => Promise<unknown>;
  buildFlow: (nodeId: string) => Promise<unknown>;
  openEvermindBuild: (nodeId: string) => void;
  loadEvermindTemplate: (nodeId: string, templateId: 'train-llm' | 'teach-code') => void;
  openBuiltinAgent: (nodeId: string, intent: BuiltinAgentSurfaceIntent) => void;
  addAgentKnowledge: (nodeId: string, content: string) => void;
  runAgentTest: (nodeId: string, testPrompt: string, expected: string) => void | Promise<void>;
  convertDiagram: (nodeId: string, format: string, diagramId?: string) => Promise<string>;
  exportArtifact: (nodeId: string, action: CanvasExportAction) => Promise<string>;
  /* ── board-scoped ── */
  removeConnection: (edgeId: string) => void;
  saveAgent: () => void;
  saveFramePreset: () => void;
  expandProject: () => void;
  loadProjectQuality: () => void;
  compareProjects: () => void;
  deliverMockup: () => void;
  expandMockupSet: () => void;
  importDataset: (file: File) => void | Promise<void>;
  visualizeDataset: () => void;
  plotDataset: () => void;
  profileDataset: (nodeId: string) => void;
  attachEvermindProject: () => void;
  expandEvermindPipeline: () => void;
  trainEvermind: () => void;
  startStandup: () => void;
  askBrain: (request: string) => void;
  resumeTailor: (nodeId: string, request: string) => void;
  resumeDetach: (nodeId: string, detachedData: Partial<CreationNodeData>) => void;
  resumeShare: (nodeId: string, kind: 'view' | 'embed') => Promise<void>;
  resumeSharesList: (nodeId: string) => Promise<CanvasResumeShare[]>;
  resumeShareRevoke: (nodeId: string, shareId: string) => Promise<void>;
}

const CanvasInspectorContext = createContext<CanvasInspectorValue | null>(null);
/** The raw provider, for a test that already holds the value. */
export const CanvasInspectorProvider = CanvasInspectorContext.Provider;

/**
 * Builds the inspector's board from what the canvas already publishes — the board, the session, the runtime and the action groups
 * (`useCanvasActionGroup`) — and provides it. It carries no state of its own: a field the groups name the same IS that group's, and
 * the few that differ (the resume shares, the publish dispatcher, the connection and diagram wrappers) are renamed here, once.
 */
export function CanvasInspectorBoard({ children }: { children: ReactNode }) {
  const { sessionId, persistence, role, canEdit } = useCanvasSessionFacts();
  const { nodes, edges } = useCanvasGraph();
  const { inspectorFocus: focus } = useCanvasPanelsSlice();
  const { brainTrace } = useCanvasTurnSlice();
  const { creatingBuild } = useCanvasBranchingSlice();
  const { t } = useCanvasI18nSlice();
  const { timeline } = useSessionTimelineSlice();
  const { members } = useCanvasRoom();
  const { lockBlocked, updateNodeData, updateWebsiteViewport } = useCanvasSync();
  const { publishSite } = useCanvasSites();
  const { openBrainDock, openBuiltinAgentSurface, removeConnection } = useCanvasActionGroup('interaction');
  const intake = useCanvasActionGroup('intake');
  const publishing = useCanvasActionGroup('publishing');
  const { startCanvasTurn } = useCanvasActionGroup('turns');
  const { exportArtifact } = useCanvasActionGroup('files');
  const resume = useCanvasActionGroup('resume');
  // The host's chat comes up with what it is asked.
  const hosted = useHostWorldPorts() !== null;
  const value = useMemo<CanvasInspectorValue>(() => ({
    ...intake, ...publishing,
    nodes, edges, focus, timeline, brainTrace, sessionId, persistence, role, editable: canEdit && !lockBlocked, members, creatingBuild,
    updateNodeData, updateWebsiteViewport, publishWebsite: publishSite, openBuiltinAgent: openBuiltinAgentSurface, exportArtifact, trainEvermind: intake.openEvermindTraining,
    removeConnection,
    convertDiagram: async (nodeId: string, format: string, diagramId?: string) => {
      const result = await intake.convertObjectToDiagram(nodeId, format, diagramId);
      return result.ok ? t(diagramId && diagramId !== '__new__' ? 'diagramAddedStatus' : 'diagramCreatedStatus') : result.error || t('drawioAppendFailed');
    },
    askBrain: (request: string) => { if (!hosted) openBrainDock(); startCanvasTurn(request); },
    resumeTailor: resume.tailorResumeFromNode, resumeDetach: resume.detachResumeFromNode, resumeShare: resume.createResumeShare,
    resumeSharesList: resume.listResumeShares, resumeShareRevoke: resume.revokeResumeShare,
  }), [brainTrace, canEdit, creatingBuild, edges, exportArtifact, focus, hosted, intake, lockBlocked, members, nodes, openBrainDock, openBuiltinAgentSurface, persistence, publishSite, publishing, removeConnection, resume, role, sessionId, startCanvasTurn, t, timeline, updateNodeData, updateWebsiteViewport]);
  return <CanvasInspectorContext.Provider value={value}>{children}</CanvasInspectorContext.Provider>;
}

/**
 * The inspector's view of its board, bound to the node it is inspecting — the same
 * names the inspector body has always used, so the body did not change shape.
 */
export function useInspectorBindings(nodeId: string) {
  const value = useContext(CanvasInspectorContext);
  if (!value) throw new Error('useInspectorBindings must be used inside CanvasInspectorProvider');
  return useMemo(() => ({
    nodes: value.nodes,
    edges: value.edges,
    focus: value.focus,
    timeline: value.timeline,
    brainTrace: value.brainTrace,
    sessionId: value.sessionId,
    persistence: value.persistence,
    role: value.role,
    editable: value.editable,
    members: value.members,
    creatingBuild: value.creatingBuild,
    onChange: (patch: Partial<CreationNodeData>) => value.updateNodeData(nodeId, patch),
    onWebsiteViewportChange: (viewport: 'desktop' | 'tablet' | 'mobile') => value.updateWebsiteViewport(nodeId, viewport),
    onRun: () => value.runWorkflow(nodeId),
    onPublishWebsite: () => value.publishWebsite(nodeId),
    onOpenBuild: () => value.openBuild(nodeId),
    onAttachBuild: (ide: IdeProject) => value.attachBuild(nodeId, ide),
    onDeleteBuildWorkspace: () => value.deleteBuildWorkspace(nodeId),
    onBuildWebsiteWithCode: () => value.buildWebsiteWithCode(nodeId),
    onGenerateVideo: () => value.generateVideo(nodeId),
    onRunCreativeAction: (action: string) => value.runCreativeAction(nodeId, action),
    onShipGame: () => value.openGamePanel(nodeId),
    onPublishListing: () => value.openPublishPanel(nodeId),
    onOpenReleases: () => value.openReleasesPanel(nodeId),
    onUnpackWorkflow: () => value.unpackWorkflow(nodeId),
    onBuildWorkflow: () => { void value.compileWorkflow(nodeId); },
    onBuildFlow: () => { void value.buildFlow(nodeId); },
    onOpenEvermindBuild: () => value.openEvermindBuild(nodeId),
    onLoadEvermindTemplate: (templateId: 'train-llm' | 'teach-code') => value.loadEvermindTemplate(nodeId, templateId),
    onRemoveConnection: value.removeConnection,
    onSaveAgent: value.saveAgent,
    onOpenBuiltinAgent: (intent: BuiltinAgentSurfaceIntent) => value.openBuiltinAgent(nodeId, intent),
    onAddAgentKnowledge: (content: string) => value.addAgentKnowledge(nodeId, content),
    onRunAgentTest: (testPrompt: string, expected: string) => value.runAgentTest(nodeId, testPrompt, expected),
    onSaveFramePreset: value.saveFramePreset,
    onExpandProject: value.expandProject,
    onLoadProjectQuality: value.loadProjectQuality,
    onCompareProjects: value.compareProjects,
    onDeliverMockup: value.deliverMockup,
    onExpandMockupSet: value.expandMockupSet,
    onImportDataset: value.importDataset,
    onVisualizeDataset: value.visualizeDataset,
    onPlotDataset: value.plotDataset,
    onProfileDataset: value.profileDataset,
    onAttachEvermindProject: value.attachEvermindProject,
    onExpandEvermindPipeline: value.expandEvermindPipeline,
    onTrainEvermind: value.trainEvermind,
    onStartStandup: value.startStandup,
    onConvertDiagram: (format: string, diagramId?: string) => value.convertDiagram(nodeId, format, diagramId),
    onExportArtifact: (action: CanvasExportAction) => value.exportArtifact(nodeId, action),
    onAskBrain: value.askBrain,
    onResumeTailor: value.resumeTailor,
    onResumeDetach: value.resumeDetach,
    onResumeShare: value.resumeShare,
    onResumeSharesList: value.resumeSharesList,
    onResumeShareRevoke: value.resumeShareRevoke,
  }), [nodeId, value]);
}
