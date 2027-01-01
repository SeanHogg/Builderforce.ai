/** The canvas's pointer: the cursor shared with peers, and what a finished stroke of the pen (or the eraser) becomes. */
import { useCallback } from 'react';
import { canvasStrokes, drawingPatch, eraseStrokes, eraserRadius, strokeFromPath } from '@/lib/canvasDrawing';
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
  const { cursorRef } = useCanvasRefsSlice();
  const { drawing } = useCanvasDrawingSlice();
  const { t } = useCanvasI18nSlice();
  const { presenceLive, sendPresence } = useCanvasRoom();
  const { canEdit } = useCanvasSessionFacts();
  const onCanvasPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!presenceLive) return;
    const point = camera()?.pointToBoard({ x: event.clientX, y: event.clientY });
    if (!point) return;
    cursorRef.current = point;
    sendPresence({ cursor: point });
  }, [camera, cursorRef, presenceLive, sendPresence]);
  /** Leaving the canvas hides this cursor from peers. */
  const onCanvasPointerLeave = useCallback(() => {
    cursorRef.current = null;
    sendPresence({ cursor: null });
  }, [cursorRef, sendPresence]);
  /**
   * Commit a finished stroke of the World's pen over the ground (`useWorldEditing`).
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

  return { commitStroke, onCanvasPointerMove, onCanvasPointerLeave };
}
