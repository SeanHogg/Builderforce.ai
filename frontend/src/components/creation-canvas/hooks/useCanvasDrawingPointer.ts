/** The board's pointer: the cursor shared with peers, and the pen's stroke from press to commit (or erase). */
import { useCallback } from 'react';
import { beginStrokePath, canvasStrokes, STROKE_MIN_POINT_DISTANCE, drawingPatch, endStrokePath, eraseStrokes, eraserRadius, extendStrokePath, strokeFromPath } from '@/lib/canvasDrawing';
import { newNode, topmostNodeAt } from '../canvasNodeHelpers';
import { useCanvasDrawingSlice, useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasRefsSlice, useCanvasSelection } from '../canvasBoardSlices';
import { useBoardCamera, type BoardPoint } from '../boardCamera';
import { useCanvasRoom } from '../canvasRuntimeContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

export function useCanvasDrawingPointer() {
  const { nodes, setNodes } = useCanvasGraph();
  const { setSelectedId } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { cursorRef, drawingPointsRef } = useCanvasRefsSlice();
  const { drawing } = useCanvasDrawingSlice();
  const { t } = useCanvasI18nSlice();
  const { presenceLive, sendPresence } = useCanvasRoom();
  const { canEdit } = useCanvasSessionFacts();
  // Derived here rather than read, so `drawingMode` narrows `drawing` the way it did in the component.
  const drawingMode = drawing !== null;

  const onCanvasPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const point = camera()?.pointToBoard({ x: event.clientX, y: event.clientY });
    if (!point) return;
    if (presenceLive) { cursorRef.current = point; sendPresence({ cursor: point }); }
    if (drawingMode) extendStrokePath(drawingPointsRef, point, STROKE_MIN_POINT_DISTANCE);
  }, [camera, cursorRef, drawingMode, drawingPointsRef, presenceLive, sendPresence]);
  const onCanvasPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    // A stroke may START ANYWHERE, including on top of a card — that is what
    // makes annotation possible. While a tool is held the canvas is a drawing
    // surface, and the cards under it are things to mark up rather than things
    // to drag. (Dragging and connecting are disabled for the same reason.)
    if (!drawingMode || !canEdit) return;
    const point = camera()?.pointToBoard({ x: event.clientX, y: event.clientY });
    if (!point) return;
    beginStrokePath(drawingPointsRef, point);
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [camera, canEdit, drawingMode, drawingPointsRef]);
  /** Leaving the board hides this cursor from peers and abandons a stroke in progress. */
  const onCanvasPointerLeave = useCallback(() => {
    cursorRef.current = null;
    endStrokePath(drawingPointsRef);
    sendPresence({ cursor: null });
  }, [cursorRef, drawingPointsRef, sendPresence]);
  /** A cancelled gesture (system gesture, lost capture) discards the stroke; it never commits. */
  const onCanvasPointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    endStrokePath(drawingPointsRef);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }, [drawingPointsRef]);
  /**
   * Commit a finished stroke, whoever drew it: the board's pointer below, or the World's pen over the ground.
   *
   * Where it LANDS is the whole difference between a drawing tool and a sketch
   * pad: a stroke over an existing drawing joins that drawing, a stroke over any
   * other object becomes an annotation that rides on it, and a stroke over empty
   * board starts a new sketch. All three go through `drawingPatch`, so the marks,
   * the card's size and its position stay in step however the drawing grew.
   */
  const commitStroke = useCallback((path: readonly BoardPoint[]) => {
    // Narrowed on `drawing` itself: the pen is what the stroke is drawn with.
    if (!drawing || !canEdit) return;
    const start = path[0];
    if (!start) return;
    const tool = drawing.tool;
    // The eraser acts on a tap; every other tool needs what `strokeFromPath` accepts.
    if (tool !== 'eraser' && !strokeFromPath(drawing, path)) return;

    if (tool === 'eraser') {
      const radius = eraserRadius(drawing.width);
      let erased = 0;
      setNodes((current) => current.flatMap((node) => {
        if (node.data.kind !== 'drawing') return [node];
        const absolute = canvasStrokes(node.data).map((stroke) => ({ ...stroke, points: stroke.points.map((item) => ({ x: item.x + node.position.x, y: item.y + node.position.y })) }));
        const kept = eraseStrokes(absolute, path, radius);
        if (kept.length === absolute.length) return [node];
        erased += absolute.length - kept.length;
        // A drawing with nothing left on it is not an empty card, it is gone.
        if (!kept.length) return [];
        const patch = drawingPatch(kept);
        return [{ ...node, position: { x: Number(patch.drawingOriginX ?? node.position.x), y: Number(patch.drawingOriginY ?? node.position.y) }, style: { width: Number(patch.drawingWidth), height: Number(patch.drawingHeight) + 44 }, data: { ...node.data, ...patch } }];
      }));
      if (erased) setNotice(t('noticeStrokesErased', { count: erased }));
      return;
    }

    const stroke = strokeFromPath(drawing, path)!;

    // The object under the first point decides where the stroke goes.
    const target = topmostNodeAt(nodes, start);
    if (target?.data.kind === 'drawing') {
      setNodes((current) => current.map((node) => {
        if (node.id !== target.id) return node;
        const absolute = canvasStrokes(node.data).map((item) => ({ ...item, points: item.points.map((position) => ({ x: position.x + node.position.x, y: position.y + node.position.y })) }));
        const patch = drawingPatch([...absolute, stroke]);
        return { ...node, position: { x: Number(patch.drawingOriginX), y: Number(patch.drawingOriginY) }, style: { width: Number(patch.drawingWidth), height: Number(patch.drawingHeight) + 44 }, data: { ...node.data, ...patch } };
      }));
      setSelectedId(target.id);
      return;
    }

    const patch = drawingPatch([stroke]);
    const node = newNode('drawing', { x: Number(patch.drawingOriginX), y: Number(patch.drawingOriginY) });
    node.style = { width: Number(patch.drawingWidth), height: Number(patch.drawingHeight) + (target ? 8 : 44) };
    node.data = {
      ...node.data,
      title: target ? t('annotationTitle', { title: target.data.title }) : t('sketchTitle'),
      ...patch,
      // An annotation names what it is ON. `annotatesId` is node DATA rather
      // than React Flow's `parentId` because only `data` survives the graph
      // round trip (see `persistedGraphFromBoard`) — a parent id would be
      // silently dropped on save and the mark would come back detached.
      ...(target ? { annotatesId: target.id, status: '' } : {}),
    };
    if (target) node.zIndex = 6;
    setNodes((current) => [...current, ...placeAppendedRef.current(current, [node])]);
    setSelectedId(node.id);
    setNotice(target ? t('noticeAnnotationAdded', { title: target.data.title }) : t('noticeSketchAdded'));
  }, [canEdit, drawing, nodes, placeAppendedRef, setNodes, setNotice, setSelectedId, t]);
  const onCanvasPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingMode) return;
    const path = endStrokePath(drawingPointsRef);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    commitStroke(path);
  }, [commitStroke, drawingMode, drawingPointsRef]);

  return { commitStroke, onCanvasPointerDown, onCanvasPointerMove, onCanvasPointerUp, onCanvasPointerCancel, onCanvasPointerLeave };
}
