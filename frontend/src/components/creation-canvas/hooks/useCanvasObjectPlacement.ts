/** Placing new objects on the board — at the viewport centre, from the palette, or from a composer idea. */
import { useCallback } from 'react';
import type { CreationNodeData, CreationObjectKind } from '../types';
import { newNode } from '../canvasNodeHelpers';
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { IDEA_KIND, ideaFromScratch } from '@/lib/ideaLog';
import { type PaletteChoice, parsePaletteChoice, stencilSeed, stencilSize } from '@/lib/canvasStencils';
import { isStepChoice, parseStepChoice } from '@/domains/workflow/domain/flowStepObject';
import { nodeKindLabel } from '@/domains/workflow/domain/stepCatalog';
import { canvasNodeDimensions } from '../creationCanvasLayout';
import { frameCanvasCards } from '../frameCanvasCards';
import { addEdge } from '@/domains/canvas/domain/boardGraph';
import { isCommandTimelineRow } from '@/lib/canvasCommandRows';
import { useCanvasDrawingSlice, useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasPromptSlice, useCanvasSelection, useCanvasViewSlice } from '../canvasBoardSlices';
import { useBoardCamera, type BoardPoint } from '../boardCamera';
import { useCanvasPlacing } from './useCanvasPlacing';
import { useReturnToGround } from './useRevealOnGround';
import { useCanvasSync, useCanvasTourRuntime } from '../canvasRuntimeContext';
import { useSessionDockSlice, useSessionTimelineSlice } from '../chrome/canvasSessionSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

export function useCanvasObjectPlacement() {
  const { cardsEditable } = useCanvasSync();
  const { localizedTourDefaults } = useCanvasTourRuntime();
  const { connectionKind } = useCanvasDrawingSlice();
  const { openNodeInspector, setObjectPicker } = useCanvasPanelsSlice();
  const { setPrompt } = useCanvasPromptSlice();
  const { t, tStep } = useCanvasI18nSlice();
  const { timeline } = useSessionTimelineSlice();
  const { nodes, setNodes, setEdges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef, worldCameraRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { phoneViewport } = useCanvasViewSlice();
  const { clearOpenPanel } = useSessionDockSlice();
  const returnToGround = useReturnToGround();
  const { placing, armPlacing, cancelPlacing } = useCanvasPlacing();
  const { sessionId, canEdit } = useCanvasSessionFacts();
  /**
   * THE one way a new object is made and appended, wherever it goes. `data` lets a caller that already HAS the object's
   * content (an editor capture, a stencil, a step) seed it in one step rather than adding an empty object and patching it.
   */
  const appendAt = useCallback((kind: CreationObjectKind, position: BoardPoint, data?: Partial<CreationNodeData>, size?: { width: number; height: number }) => {
    const node = newNode(kind, position);
    if (kind === 'guidedTour') node.data = { ...node.data, ...localizedTourDefaults() };
    if (kind === 'chat') node.data = { ...node.data, messages: timeline.filter((message) => !isCommandTimelineRow(message)).map((message) => ({ role: message.messageRole, content: message.body, createdAt: message.createdAt })) };
    if (data) node.data = { ...node.data, ...data };
    // A stencil's PROPORTIONS are part of the preset — a hexagon at 190x170 reads as a
    // hexagon and at 190x90 reads as a smudge. Written onto the node's style, which is
    // where the board already keeps an authored size and where the resizer writes, so
    // there is not a second place a card's width lives.
    if (size) node.style = { ...node.style, width: size.width, height: size.height };
    setNodes((current) => [...current, ...placeAppendedRef.current(current, [node])]);
    trackActivity('creation_object_added', { sessionId, metadata: { clientSurface: canvasSurface(), objectKinds: [kind] } });
    return node;
  }, [localizedTourDefaults, placeAppendedRef, sessionId, setNodes, timeline]);

  /**
   * Create one object at the centre of the viewport and append it to the board — and
   * nothing else. The half of `addAtCenter` a SURFACE needs: the Ideas scratchpad adds a
   * card per captured line and must not select it or open its inspector, because the
   * reader is still typing into the list. Callers gate on edit rights themselves.
   */
  const appendAtCenter = useCallback((kind: CreationObjectKind, data?: Partial<CreationNodeData>, size?: { width: number; height: number }) => {
    return appendAt(kind, camera()?.centre() ?? { x: 500, y: 300 }, data, size);
  }, [appendAt, camera]);

  /**
   * WHAT ENTER MEANS ON THE SCRATCHPAD — the `captureIdea` composer intent, wired to the
   * SAME board mutation the retired `IdeaCaptureForm` called. It clears the prompt on
   * success and only on success: a line that produced no card must not be thrown away.
   */
  const captureIdeaFromComposer = useCallback((text: string) => {
    if (!cardsEditable) return;
    const data = ideaFromScratch(text);
    if (!data) return;
    appendAtCenter(IDEA_KIND, data as Partial<CreationNodeData>);
    setPrompt('');
  }, [appendAtCenter, cardsEditable, setPrompt]);

  const addAtCenter = useCallback((kind: CreationObjectKind, data?: Partial<CreationNodeData>, size?: { width: number; height: number }) => {
    if (!canEdit) { setNotice(t('roleCannotEdit')); return; }
    const node = appendAtCenter(kind, data, size);
    setSelectedId(node.id); setSelectedIds([node.id]);
    frameCanvasCards(camera, [node.id]);
    // A deliberate "add a Project/Task/Website" from the palette is a request to
    // configure it, not a glance at an existing card — so the panel opens WIDE here,
    // where a click on an existing card opens the short one.
    if (node.data.kind !== 'chat') openNodeInspector(node.id);
    setNotice(t('objectAdded', { title: node.data.title }));
  }, [appendAtCenter, canEdit, camera, openNodeInspector, setNotice, setSelectedId, setSelectedIds, t]);

  /**
   * What choosing an object in the picker DOES.
   *
   * With a source node it is an INSERT: the object is created to the right of that node
   * and wired to it in one action, which is the difference between "add a step" and "add
   * an object" — and the reason the board could previously only be built by prompting.
   * Without one it is the bar's plain add, which is `addAtCenter` unchanged.
   */
  /**
   * ONE decode of a palette choice, for every way of placing one.
   *
   * The palette hands back THREE vocabularies through one string: an object kind, a
   * stencil (a preset of the untyped card — `canvasStencils.ts`), and a step (one of
   * the ~60 executable kinds, or an integration preset over one — `flowStepObject.ts`).
   * Each has its own declared prefix and its own parser, and this is the only place
   * that asks all three, so clicking a row, inserting after a card and dragging onto
   * the board cannot disagree about what was chosen.
   */
  const choiceSeed = useCallback((choice: PaletteChoice): { kind: CreationObjectKind; seed?: Partial<CreationNodeData>; size?: { width: number; height: number } } => {
    if (isStepChoice(choice)) {
      // Named in the author's language once, at creation — a step's title is workflow
      // data they then own, not chrome that re-translates under them.
      const step = parseStepChoice(choice, (meta) => nodeKindLabel(meta, tStep));
      if (step) return { kind: 'flowStep', seed: step as Partial<CreationNodeData> };
    }
    const picked = parsePaletteChoice(choice);
    if (picked) return { kind: 'sticky', seed: stencilSeed(picked.stencil) as Partial<CreationNodeData>, size: stencilSize(picked.stencil) };
    return { kind: choice as CreationObjectKind };
  }, [tStep]);

  /** A palette choice put down at a point somebody gave: a drop, or the spot pressed on the World's ground. */
  const placeChoiceAt = useCallback((choice: PaletteChoice, point: BoardPoint) => {
    if (!canEdit) { setNotice(t('roleCannotEdit')); return; }
    const { kind, seed, size } = choiceSeed(choice);
    const node = appendAt(kind, point, seed, size);
    setSelectedId(node.id); setSelectedIds([node.id]); openNodeInspector(node.id);
  }, [appendAt, canEdit, choiceSeed, openNodeInspector, setNotice, setSelectedId, setSelectedIds, t]);

  const pickObject = useCallback((choice: PaletteChoice, fromNodeId?: string) => {
    setObjectPicker(null);
    const { kind, seed, size } = choiceSeed(choice);
    // Over the World's ground a plain add waits for the spot to be pressed; with no ground drawn it goes to the middle.
    if (!fromNodeId && canEdit && worldCameraRef?.current) {
      // A phone's panel covers the ground, so the spot could not be pressed under it.
      if (phoneViewport) { clearOpenPanel(); returnToGround(); }
      armPlacing({ choice, kind, size, ...(seed?.title && { title: seed.title }) });
      return;
    }
    if (!fromNodeId) { addAtCenter(kind, seed, size); return; }
    if (!canEdit) { setNotice(t('roleCannotEdit')); return; }
    const source = nodes.find((node) => node.id === fromNodeId);
    if (!source) { addAtCenter(kind, seed, size); return; }
    // Beside it, not on top of it — far enough right that the two cards and the edge
    // between them are all legible without an immediate re-layout.
    const node = newNode(kind, { x: source.position.x + (canvasNodeDimensions(source).width || 300) + 90, y: source.position.y });
    if (seed) node.data = { ...node.data, ...seed };
    if (size) node.style = { ...node.style, width: size.width, height: size.height };
    setNodes((current) => [...current, ...placeAppendedRef.current(current, [node])]);
    setEdges((current) => addEdge({ id: crypto.randomUUID(), source: fromNodeId, target: node.id, type: connectionKind }, current));
    setSelectedId(node.id); setSelectedIds([node.id]);
    frameCanvasCards(camera, [node.id]);
    if (node.data.kind !== 'chat') openNodeInspector(node.id);
    setNotice(t('objectAdded', { title: node.data.title }));
    trackActivity('creation_object_added', { sessionId, metadata: { clientSurface: canvasSurface(), objectKinds: [kind] } });
  }, [addAtCenter, armPlacing, canEdit, choiceSeed, clearOpenPanel, connectionKind, camera, nodes, openNodeInspector, phoneViewport, placeAppendedRef, returnToGround, sessionId, setEdges, setNodes, setNotice, setObjectPicker, setSelectedId, setSelectedIds, t, worldCameraRef]);
  return { addAtCenter, placeChoiceAt, placing, cancelPlacing, captureIdeaFromComposer, pickObject, appendAtCenter };
}
