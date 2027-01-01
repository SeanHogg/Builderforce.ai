/** Applying template packs, frame presets and server templates to the board. */
import { useCallback } from 'react';
import type { CreationTemplate } from '@/lib/templates/creationTemplates';
import { expandTemplateWorkflows } from '../expandTemplateWorkflows';
import { newNode } from '../canvasNodeHelpers';
import { frameCanvasCards } from '../frameCanvasCards';
import { localizePack } from '@/lib/templates/localizePack';
import { creationObjectMutableFields } from '../creationObjectRegistry';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import type { FramePreset } from '../canvasBoardTypes';
import { persistedGraphFromBoard } from '@/domains/canvas/domain/canvasBoard';
import { creationSessionsApi, type CreationTemplate as ServerCreationTemplate } from '@/lib/builderforceApi';
import { faultText } from '@/lib/apiClient';
import { flowFromSession } from '../canvasBoardLoad';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection, useCanvasTemplatesSlice } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionObjectsSlice } from '../chrome/canvasSessionSlices';

/**
 * Everything is read from context: the board, the session, the revision and the template state. `awaitingText` says why the server
 * cannot be asked about the session, when it cannot (`useAwaitingServerText`).
 */
export function useCanvasTemplates(awaitingText: string | null = null) {
  const { commitRevision, revisionRef } = useCanvasRefsSlice();
  const { canvasText, locale, t, templateText } = useCanvasI18nSlice();
  const { setFramePresets, setServerTemplates, setTemplateOpen } = useCanvasTemplatesSlice();
  const { setPersistedObjectIds } = useSessionObjectsSlice();
  const { setNodes, setEdges } = useCanvasGraph();
  const { selectedNode, setSelectedId } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { sessionId, persistence, canEdit } = useCanvasSessionFacts();
  const applyTemplate = useCallback((pack: CreationTemplate) => {
    if (!canEdit) return;
    // A pack that still authors a legacy `workflow` card is lowered to a frame of
    // `flowStep`s first — the same lowering opening a legacy card performs — so
    // placing a marketplace pack never mints the object the deprecation removed.
    // Resolve the pack's copy (titles, seeded data, connection labels, the worked
    // course) through the board's catalogs BEFORE anything is placed: what is placed
    // is persisted, so an English copy written here would stay English.
    const localized = localizePack(pack, { text: canvasText, has: (key) => t.has(key as never) }, locale);
    const template = expandTemplateWorkflows(localized, {
      untitledStep: (position: number) => t('flowStep.untitledStep', { position }),
      framePurpose: t('flowStep.framePurpose'),
    });
    const center = camera()?.centre() ?? { x: 500, y: 260 };
    const created = template.objects.map((item) => {
      const node = newNode(item.kind, { x: center.x + item.x - 520, y: center.y + item.y - 180 });
      node.data = { ...node.data, ...(item.data ?? {}), ...(item.title ? { title: item.title } : {}) };
      return node;
    });
    const createdEdges = (template.connections ?? []).map((edge) => ({ id: crypto.randomUUID(), source: created[edge.source].id, target: created[edge.target].id, type: 'smoothstep', label: edge.label }));
    // An edge that declares a `ref` also WIRES it: the source card's title lands in the
    // named field on the target, which is the form every canvas reference already takes.
    // Written here rather than in the pack data because the title is only decided at
    // placement — an item may carry its own `title` or fall back to the kind's label —
    // and a pack that hard-coded the string would break the moment either changed.
    // Guarded by the registry's own mutable-field list, so a pack cannot use this to set
    // a field the kind does not accept from an author.
    for (const edge of template.connections ?? []) {
      if (!edge.ref) continue;
      const source = created[edge.source];
      const target = created[edge.target];
      const title = typeof source?.data?.title === 'string' ? source.data.title : '';
      if (!title || !target || !creationObjectMutableFields(target.data.kind).includes(edge.ref)) continue;
      target.data = { ...target.data, [edge.ref]: title };
    }
    setNodes((current) => [...current, ...placeAppendedRef.current(current, created)]); setEdges((current) => [...current, ...createdEdges]); setTemplateOpen(false); setNotice(t('noticeTemplateAddedMarketplace', { name: templateText(template, 'name') }));
    trackActivity('creation_object_pack_added', { sessionId, metadata: { clientSurface: canvasSurface(), templateId: template.id, objectKinds: template.objects.map((item) => item.kind) } });
    frameCanvasCards(camera, created.map(({ id }) => id));
  }, [canEdit, canvasText, camera, locale, placeAppendedRef, sessionId, setEdges, setNodes, setNotice, setTemplateOpen, t, templateText]);

  const addFramePreset = useCallback((preset: FramePreset) => {
    if (!canEdit) return;
    const position = camera()?.centre() ?? { x: 500, y: 260 };
    const node = newNode('frame', position); node.data = { ...preset.data, title: preset.name };
    setNodes((current) => [...current, ...placeAppendedRef.current(current, [node])]); setSelectedId(node.id); setTemplateOpen(false); setNotice(t('noticeFramePresetAdded', { name: preset.name }));
    frameCanvasCards(camera, [node.id]);
  }, [canEdit, camera, placeAppendedRef, setNodes, setNotice, setSelectedId, setTemplateOpen, t]);

  const saveFramePreset = useCallback(() => {
    if (selectedNode?.data.kind !== 'frame') return;
    const preset: FramePreset = { id: crypto.randomUUID(), name: selectedNode.data.title, data: { ...selectedNode.data } };
    if (persistence === 'server') {
      const graph = persistedGraphFromBoard({ nodes: [{ ...selectedNode, id: crypto.randomUUID(), position: { x: 80, y: 80 } }], edges: [] });
      void creationSessionsApi.templates.create({ name: preset.name, description: 'Reusable Canvas frame', category: 'Frame', visibility: 'private', graph }).then(() => {
        setNotice(t('noticeFrameSavedAccount'));
        return creationSessionsApi.templates.list();
      }).then((result) => setServerTemplates(result.templates)).catch((error) => setNotice(faultText(error, t('noticeSaveTemplateFailed'))));
      return;
    }
    setFramePresets((current) => { const next = [...current.filter((item) => item.name !== preset.name), preset].slice(-20); localStorage.setItem('builderforce:create-frame-presets', JSON.stringify(next)); return next; });
    setNotice(t('noticeFrameSavedLibrary'));
  }, [persistence, selectedNode, setFramePresets, setNotice, setServerTemplates, t]);

  const applyServerTemplate = useCallback((template: ServerCreationTemplate) => {
    if (persistence !== 'server' || !canEdit) return;
    if (awaitingText) { setNotice(awaitingText); return; }
    setNotice(t('noticeAddingTemplate', { name: template.name }));
    void creationSessionsApi.templates.apply(sessionId, template.id, revisionRef.current).then(async (result) => {
      commitRevision(result.revision);
      const detail = await creationSessionsApi.get(sessionId);
      const flow = flowFromSession(detail);
      setNodes(flow.nodes); setEdges(flow.edges); setPersistedObjectIds(new Set(flow.nodes.map((node) => node.id))); setTemplateOpen(false); setNotice(t('noticeTemplateAdded', { name: template.name }));
      frameCanvasCards(camera, result.objectIds);
    }).catch((error) => setNotice(faultText(error, t('noticeTemplateFailed'))));
  }, [awaitingText, canEdit, commitRevision, camera, persistence, revisionRef, sessionId, setEdges, setNodes, setNotice, setPersistedObjectIds, setTemplateOpen, t]);
  return { applyTemplate, applyServerTemplate, addFramePreset, saveFramePreset };
}
