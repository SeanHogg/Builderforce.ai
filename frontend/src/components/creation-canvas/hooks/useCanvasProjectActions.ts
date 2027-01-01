/** Project objects — expand, compare and load quality (mockups are `useCanvasMockupActions`). */
import { useCallback } from 'react';
import { canvasProjectId, canvasProjectNodes } from '@/lib/canvasProjectRef';
import { agileMetricsApi, creationSessionsApi, tasksApi, taskSpecsApi, toolsApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import type { CreationNodeData, CreationObjectKind } from '../types';
import type { CreationFlowNode } from '../CreationNode';
import { formatResourceRef } from '@builderforce/creation-canvas-contract';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { faultText } from '@/lib/apiClient';
import { createFlowStepData } from '@/domains/workflow/domain/flowStepObject';
import { fetchProjects } from '@/lib/api';
import { computeProjectHealth } from '@/lib/projectHealth';
import { newNode } from '../canvasNodeHelpers';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

const reportOutcomeFailure = recordedFailure('Recording a project outcome', undefined);

/**
 * Project objects — everything is read from context (the board, the session, the translator, the inspector door). `awaitingText` says
 * why the server cannot be asked about the session, when it cannot (`useAwaitingServerText`).
 */
export function useCanvasProjectActions(awaitingText: string | null = null) {
  const { nodes, setNodes, setEdges } = useCanvasGraph();
  const { selectedNode, setSelectedId } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef } = useCanvasFlowRefs();
  const { t } = useCanvasI18nSlice();
  const { openNodeInspector } = useCanvasPanelsSlice();
  const { sessionId, persistence, requireAccount } = useCanvasSessionFacts();
  const expandProject = useCallback(() => {
    const project = selectedNode?.data.kind === 'project' ? selectedNode : nodes.find((node) => node.data.kind === 'project');
    if (!project) {
      setNotice(t('noticeAddOrSelectProject'));
      return;
    }
    const projectId = canvasProjectId(project.data);
    if (persistence === 'server' && projectId != null) {
      if (awaitingText) { setNotice(awaitingText); return; }
      setNotice(t('noticeLoadingRelationships'));
      const lens = ['delivery', 'metrics', 'customer-feedback'].includes(String(project.data.projectLens))
        ? project.data.projectLens as 'delivery' | 'metrics' | 'customer-feedback'
        : 'everything';
      void creationSessionsApi.expandProject(sessionId, projectId, lens).then(async (expanded) => {
        const taskDetails = new Map<string, CreationNodeData>();
        await Promise.all(expanded.resources.filter((item) => item.kind === 'task' && item.resourceType === 'task').map(async (item) => {
          const taskId = Number(item.resourceId);
          if (!Number.isInteger(taskId) || taskId <= 0) return;
          try {
            const [task, specs] = await Promise.all([tasksApi.get(taskId), taskSpecsApi.list(taskId).catch(recordedFailure('Reading a task\'s specs for the project expansion', [] as Awaited<ReturnType<typeof taskSpecsApi.list>>))]);
            const primaryPrd = specs.find((spec) => spec.isPrimary) ?? specs[0];
            const agentNode = expanded.resources.find((resource) => resource.kind === 'agent' && String(resource.resourceId) === String(task.assignedAgentRef));
            taskDetails.set(String(item.resourceId), {
              kind: 'task', title: task.title, taskKey: task.key, status: task.status,
              content: task.description || undefined, priority: task.priority,
              agentRef: task.assignedAgentRef || undefined,
              storyPoints: task.storyPoints ?? undefined,
              investorMilestone: task.investorMilestone === true,
              assignee: agentNode?.title || task.assignedAgentRef || (task.assignedUserId ? 'Assigned teammate' : undefined),
              prdTitle: primaryPrd?.goal || undefined, prdStatus: primaryPrd?.status || undefined,
              prdSummary: primaryPrd?.prd?.replace(/[#*_`>\[\]]/g, '').trim().slice(0, 240) || undefined,
              prdCount: specs.length,
            });
          } catch (error) { reportOutcomeFailure(error); /* Keep the relationship card available when task detail is inaccessible. */ }
        }));
        const related: CreationFlowNode[] = [
          ...expanded.resources.slice(0, 24).map((item, index): CreationFlowNode => ({
            id: crypto.randomUUID(), type: 'creation',
            position: { x: project.position.x + 390 + (index % 3) * 300, y: project.position.y - 180 + Math.floor(index / 3) * 190 },
            data: { kind: item.kind as CreationObjectKind, title: item.title, status: item.status, subtitle: item.subtitle ?? undefined, ...(item.kind === 'task' ? taskDetails.get(String(item.resourceId)) : undefined), resourceId: formatResourceRef(item.resourceType, item.resourceId) ?? undefined, workflowExecutable: item.workflowExecutable, resourceSubtype: item.resourceSubtype },
          })),
          ...expanded.generated.map((item, index): CreationFlowNode => ({
            id: crypto.randomUUID(), type: 'creation', position: { x: project.position.x + 390 + index * 370, y: project.position.y - 430 },
            data: { kind: item.kind as CreationObjectKind, title: item.title, status: item.status, sourceProjectId: projectId, expansionKey: item.key },
          })),
        ];
        const knownResources = new Set(nodes.map((node) => node.data.resourceId).filter(Boolean));
        const knownNative = new Set(nodes.map((node) => String(node.data.expansionKey || `${node.data.kind}:${node.data.title}`)));
        const additions = related.filter((node) => node.data.resourceId ? !knownResources.has(node.data.resourceId) : !knownNative.has(String(node.data.expansionKey || `${node.data.kind}:${node.data.title}`)));
        setNodes((current) => [...current, ...placeAppendedRef.current(current, additions)]);
        setEdges((current) => [...current, ...additions.map((node) => ({ id: crypto.randomUUID(), source: project.id, target: node.id, type: 'smoothstep', label: node.data.kind }))]);
        setNotice(additions.length ? `${additions.length} related project items added` : t('noticeLensAlreadyExpanded'));
        trackActivity('creation_project_expanded', { sessionId, metadata: { clientSurface: canvasSurface(), projectId } });
      }).catch((error) => setNotice(faultText(error, t('noticeExpandProjectFailed'))));
      return;
    }
    // A SECTION, not a legacy `workflow` card: the canvas IS the workflow. Sized so
    // its steps' centres stay inside it and the 'Next delivery task' card seeded
    // below it stays clear — see `initialNodes`' own frame for the same accounting.
    const deliveryFramePosition = { x: project.position.x + 850, y: project.position.y - 150 };
    // Persisted with the board, so minted in the board's language.
    const projectTitle = project.data.title ?? '';
    const deliveryTitle = t('runtimeObject.deliveryWorkflow');
    const related: CreationFlowNode[] = [
      { id: crypto.randomUUID(), type: 'creation', position: { x: project.position.x + 330, y: project.position.y - 150 }, data: { kind: 'dashboard', title: t('runtimeObject.projectHealth', { title: projectTitle }) } },
      { id: crypto.randomUUID(), type: 'creation', position: { x: project.position.x + 330, y: project.position.y + 100 }, data: { kind: 'roadmap', title: t('runtimeObject.projectRoadmap', { title: projectTitle }), status: t('runtimeObject.status.live') } },
      { id: crypto.randomUUID(), type: 'creation', position: deliveryFramePosition, style: { width: 380, height: 220 }, zIndex: -1, data: { kind: 'frame', title: deliveryTitle, framePurpose: t('flowStep.framePurpose') } },
      { id: crypto.randomUUID(), type: 'creation', position: { x: project.position.x + 850, y: project.position.y + 150 }, data: { kind: 'task', title: t('runtimeObject.nextDeliveryTask'), status: t('runtimeObject.status.ready'), role: t('seedBoard.strategist') } },
    ];
    const additions = related.filter((candidate) => !nodes.some((node) => node.data.kind === candidate.data.kind && node.data.title === candidate.data.title));
    // The frame's own steps, added only when the frame itself was — re-expanding an
    // already-present section must not duplicate what is already inside it.
    const deliveryFrame = additions.find((candidate) => candidate.data.kind === 'frame' && candidate.data.title === deliveryTitle);
    const deliveryTrigger: CreationFlowNode | null = deliveryFrame ? { id: crypto.randomUUID(), type: 'creation', position: { x: deliveryFramePosition.x + 30, y: deliveryFramePosition.y + 50 }, style: { width: 140, height: 150 }, data: createFlowStepData('trigger', t('runtimeObject.sprintCadence')) as CreationNodeData } : null;
    const deliveryTask: CreationFlowNode | null = deliveryFrame ? { id: crypto.randomUUID(), type: 'creation', position: { x: deliveryFramePosition.x + 200, y: deliveryFramePosition.y + 50 }, style: { width: 140, height: 150 }, data: createFlowStepData('agent', t('runtimeObject.shipNextTask')) as CreationNodeData } : null;
    const deliverySteps = [deliveryTrigger, deliveryTask].filter((step): step is CreationFlowNode => step !== null);
    setNodes((current) => [...current, ...placeAppendedRef.current(current, [...additions, ...deliverySteps])]);
    setEdges((current) => [
      ...current,
      ...additions.map((candidate) => ({ id: crypto.randomUUID(), source: project.id, target: candidate.id, type: 'smoothstep' })),
      ...(deliveryTrigger && deliveryTask ? [{ id: crypto.randomUUID(), source: deliveryTrigger.id, target: deliveryTask.id, type: 'smoothstep', data: { connectionKind: 'control' } }] : []),
    ]);
    setNotice(t('noticeRelationshipsAdded'));
    trackActivity('creation_project_expanded', { sessionId, metadata: { clientSurface: canvasSurface(), projectId: Number.isInteger(projectId) ? projectId : undefined } });
  }, [awaitingText, nodes, persistence, placeAppendedRef, selectedNode, sessionId, setEdges, setNodes, setNotice, t]);

  const compareProjects = useCallback(() => {
    if (persistence !== 'server') { requireAccount('compare', 'Create an account to compare projects', 'Project comparisons use live tenant projects, delivery metrics, feature evidence, and saved source references.'); return; }
    const projectNodes = canvasProjectNodes(nodes).slice(0, 6);
    if (projectNodes.length < 2) { setNotice(t('noticeNeedTwoProjects')); return; }
    setNotice(t('noticeLoadingEvidence'));
    void fetchProjects().then(async (available) => {
      const byId = new Map(available.map((project) => [project.id, project]));
      const evidence = await Promise.all(projectNodes.map(async (node) => {
        const projectId = canvasProjectId(node.data)!;
        const project = byId.get(projectId);
        if (!project) throw new Error(`Project ${projectId} is no longer accessible`);
        const [velocity, tasks, quality] = await Promise.all([
          agileMetricsApi.derivedVelocity(projectId).catch(recordedFailure('Reading a project\'s velocity for the comparison', null)),
          tasksApi.list(projectId).catch(recordedFailure('Reading a project\'s tasks for the comparison', [] as Awaited<ReturnType<typeof tasksApi.list>>)),
          toolsApi.projectScore(projectId).catch(recordedFailure('Reading a project\'s quality for the comparison', null)),
        ]);
        const health = computeProjectHealth(project);
        const diagnostics = quality?.diagnostics.map((diagnostic) => ({
          toolId: diagnostic.toolId, name: diagnostic.name, icon: diagnostic.icon,
          score: diagnostic.score, scoreLabel: diagnostic.scoreLabel, headline: diagnostic.headline,
          gapCount: diagnostic.gapCount, remediation: diagnostic.remediation,
          recommendations: diagnostic.result.recommendations,
        })) ?? [];
        return {
          projectId, name: project.name, status: project.status || 'active', progress: health.progressPct,
          health: health.healthScore, healthTier: health.tier, open: health.open, blocked: health.blocked,
          overdue: health.overdue, velocity: velocity?.averageVelocity ?? null,
          qualityScore: quality?.result.score ?? null, qualityLabel: quality?.result.scoreLabel ?? null,
          qualityHeadline: quality?.result.headline ?? 'No quality diagnostics have been run', diagnostics,
          diagnosticCount: diagnostics.length, gapCount: diagnostics.reduce((total, diagnostic) => total + diagnostic.gapCount, 0),
          recommendations: diagnostics.flatMap((diagnostic) => diagnostic.recommendations.map((recommendation) => ({ ...recommendation, diagnostic: diagnostic.name, score: diagnostic.score }))).slice(0, 6),
          features: tasks.filter((task) => !['done', 'closed', 'cancelled'].includes(task.status)).slice(0, 5).map((task) => task.title),
        };
      }));
      const comparison = newNode('projectComparison', { x: Math.max(...projectNodes.map((node) => node.position.x)) + 430, y: Math.min(...projectNodes.map((node) => node.position.y)) });
      comparison.data = {
        ...comparison.data, title: `${evidence.map((project) => project.name).join(' vs ')}`, status: 'Live evidence', projects: evidence,
        fetchedAt: new Date().toISOString(), sources: evidence.flatMap((project) => [
          { label: `${project.name} project metrics`, resource: `/api/projects`, projectId: project.projectId },
          { label: `${project.name} velocity`, resource: `/api/agile/velocity/derived?projectId=${project.projectId}`, projectId: project.projectId },
          { label: `${project.name} feature/task evidence`, resource: `/api/tasks?projectId=${project.projectId}`, projectId: project.projectId },
          { label: `${project.name} quality diagnostics`, resource: `/api/tools/projects/${project.projectId}/score`, projectId: project.projectId },
        ]),
      };
      setNodes((current) => [...current.map((node) => {
        const projectId = canvasProjectId(node.data);
        const project = projectId ? evidence.find((candidate) => candidate.projectId === projectId) : null;
        return project ? { ...node, data: { ...node.data, ...project, qualityUpdatedAt: comparison.data.fetchedAt } } : node;
      }), comparison]);
      setEdges((current) => [...current, ...projectNodes.map((project) => ({ id: crypto.randomUUID(), source: project.id, target: comparison.id, label: 'compared in', type: 'smoothstep', animated: true }))]);
      setSelectedId(comparison.id);
      openNodeInspector(comparison.id);
      setNotice(t('noticeComparisonAdded'));
      trackActivity('creation_projects_compared', { sessionId, metadata: { clientSurface: canvasSurface(), projectCount: projectNodes.length } });
    }).catch((error) => setNotice(faultText(error, t('noticeCompareProjectsFailed'))));
  }, [nodes, openNodeInspector, persistence, requireAccount, sessionId, setEdges, setNodes, setNotice, setSelectedId, t]);

  const loadProjectQuality = useCallback(() => {
    const project = selectedNode?.data.kind === 'project' ? selectedNode : null;
    const projectId = project ? canvasProjectId(project.data) : null;
    if (!project || projectId == null) {
      if (persistence === 'local') requireAccount('diagnostics', 'Create an account to load project quality', 'Quality diagnostics are saved against a canonical project and include current results, gaps, and remediation recommendations.');
      else setNotice(t('noticeAttachForQuality'));
      return;
    }
    const validationCorrelationId = crypto.randomUUID();
    const validationStartedAt = performance.now();
    void creationSessionsApi.recordOutcome(sessionId, { correlationId: validationCorrelationId, action: 'artifact.validate', phase: 'started', projectId: Number(projectId), artifactId: project.id }).catch(reportOutcomeFailure);
    setNotice(t('noticeLoadingQuality'));
    void toolsApi.projectScore(Number(projectId)).then((quality) => {
      const diagnostics = quality.diagnostics.map((diagnostic) => ({
        toolId: diagnostic.toolId, name: diagnostic.name, icon: diagnostic.icon,
        score: diagnostic.score, scoreLabel: diagnostic.scoreLabel, headline: diagnostic.headline,
        gapCount: diagnostic.gapCount, remediation: diagnostic.remediation,
        recommendations: diagnostic.result.recommendations,
      }));
      const recommendations = diagnostics.flatMap((diagnostic) => diagnostic.recommendations.map((recommendation) => ({ ...recommendation, diagnostic: diagnostic.name, score: diagnostic.score }))).slice(0, 8);
      const qualityData = {
        qualityScore: quality.result.score, qualityLabel: quality.result.scoreLabel,
        qualityHeadline: quality.result.headline, diagnosticCount: diagnostics.length,
        gapCount: diagnostics.reduce((total, diagnostic) => total + diagnostic.gapCount, 0),
        diagnostics, recommendations, qualityUpdatedAt: new Date().toISOString(),
      };
      const existing = nodes.find((node) => node.data.kind === 'diagnostics' && node.data.qualityProjectId === Number(projectId));
      const qualityNode = existing ?? newNode('diagnostics', { x: project.position.x + 390, y: project.position.y });
      qualityNode.data = { ...qualityNode.data, ...qualityData, qualityProjectId: Number(projectId), title: `${project.data.title} quality`, status: diagnostics.length ? 'Diagnostics current' : 'Not yet assessed', items: diagnostics };
      setNodes((current) => existing
        ? current.map((node) => node.id === project.id ? { ...node, data: { ...node.data, ...qualityData } } : node.id === existing.id ? { ...node, data: qualityNode.data } : node)
        : [...current.map((node) => node.id === project.id ? { ...node, data: { ...node.data, ...qualityData } } : node), qualityNode]);
      if (!existing) setEdges((current) => [...current, { id: crypto.randomUUID(), source: project.id, target: qualityNode.id, label: 'quality evidence', type: 'smoothstep', animated: true }]);
      setSelectedId(qualityNode.id);
      openNodeInspector(qualityNode.id);
      setNotice(diagnostics.length ? `${diagnostics.length} quality diagnostics added to the canvas` : t('noticeQualityCardAdded'));
      void creationSessionsApi.recordOutcome(sessionId, { correlationId: validationCorrelationId, action: 'artifact.validate', phase: 'validated', projectId: Number(projectId), artifactId: project.id, durationMs: performance.now() - validationStartedAt, metricKey: 'validation_pass', metricValue: Number(quality.result.score ?? 0) >= 70 ? 1 : 0, unit: 'boolean', metadata: { score: quality.result.score, diagnosticCount: diagnostics.length } }).catch(reportOutcomeFailure);
    }).catch((error) => {
      void creationSessionsApi.recordOutcome(sessionId, { correlationId: validationCorrelationId, action: 'artifact.validate', phase: 'failed', projectId: Number(projectId), artifactId: project.id, durationMs: performance.now() - validationStartedAt }).catch(reportOutcomeFailure);
      setNotice(faultText(error, t('noticeLoadQualityFailed')));
    });
  }, [nodes, openNodeInspector, persistence, requireAccount, selectedNode, sessionId, setEdges, setNodes, setNotice, setSelectedId, t]);

  return { expandProject, compareProjects, loadProjectQuality };
}
