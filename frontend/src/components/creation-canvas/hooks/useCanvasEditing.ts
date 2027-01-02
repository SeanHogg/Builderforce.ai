/** Editing the board — undo/redo, selection operations, frames, locks and visibility. */
import { useCallback, useRef } from 'react';
import type { CreationFlowNode } from '../CreationNode';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasNoticeWriters, useCanvasSelection } from '../canvasBoardSlices';
import { useBoardCamera } from '../boardCamera';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useExpandFramesOnPlacement } from '@/domains/canvas/presentation/useExpandFramesOnPlacement';
import { toFrameBox } from '../useFramedBoard';
import { alignCanvasNodesLeft, canvasNodeDimensions, canvasPlacementUnlocked } from '../creationCanvasLayout';
import { newNode } from '../canvasNodeHelpers';
import { moveNodesIntoFrame } from '../canvasIntoFrame';
import { creationObjectName } from '../creationObjectRegistry';
import { canvasPlacementFlags } from '@/domains/canvas/domain/canvasObject';
import { withoutDeletedNodes } from '@/domains/canvas/domain/canvasSystemNames';
import { useLatestRef } from './useLatestRef';
import { useCanvasFocusSlice, useCanvasI18nSlice, useCanvasPanelsSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useOneHistory } from '../worldBuild/useOneHistory';
import { useCanvasHistorySteps } from './useCanvasHistoryCheckpoint';

export function useCanvasEditing() {
  const { cardsEditable, nodesRef, framedBoardRef, updateNodeData, heldByOthers } = useCanvasSync();
  const { setFrameFocus } = useCanvasFocusSlice();
  const { setNodePanel } = useCanvasPanelsSlice();
  const { setScopeMode } = useCanvasViewSlice();
  const { t } = useCanvasI18nSlice();
  const { nodes, setNodes, edges, setEdges } = useCanvasGraph();
  /** By ref, for the delete every open card holds (`deleteObjects`). */
  const latestEdges = useLatestRef(edges), latestHeld = useLatestRef(heldByOthers);
  const { selectedId, setSelectedId, selectedIds, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  const { journalRef, historyApplyingRef } = useCanvasActionHistory();
  const { stepBack, stepForward } = useCanvasHistorySteps();
  const { canEdit } = useCanvasSessionFacts();
  /** The copied objects live here alone: only copy and paste ever touch them. */
  const canvasClipboardRef = useRef<{ nodes: CreationFlowNode[]; edges: Edge[] } | null>(null);
  const undoBoard = useCallback(() => {
    if (!stepBack()) { journalRef.current.record({ kind: 'user', label: 'undo', ok: false, detail: 'nothing to undo' }); setNotice(t('noticeNothingToUndo')); return; }
    journalRef.current.record({ kind: 'user', label: 'undo' }); setNotice(t('noticeChangeUndone'));
  }, [journalRef, setNotice, stepBack, t]);
  const redoBoard = useCallback(() => {
    if (!stepForward()) { journalRef.current.record({ kind: 'user', label: 'redo', ok: false, detail: 'nothing to redo' }); setNotice(t('noticeNothingToRedo')); return; }
    journalRef.current.record({ kind: 'user', label: 'redo' }); setNotice(t('noticeChangeRedone'));
  }, [journalRef, setNotice, stepForward, t]);
  const { undo, redo } = useOneHistory({ undo: undoBoard, redo: redoBoard });

  // Operator decision 2026-09-12: anything placed into a COLLAPSED frame — dropped,
  // dragged, pasted, imported, applied from Brain, adopted from a collaborator — opens
  // it. Diffed off the board state because that is the one path every placement shares.
  useExpandFramesOnPlacement(nodes, setNodes, { toBox: toFrameBox, enabled: cardsEditable, suspended: historyApplyingRef });

  const selectionIds = useCallback(() => selectedIds.length ? selectedIds : selectedId ? [selectedId] : [], [selectedId, selectedIds]);

  /**
   * REMOVE OBJECTS — and every connection into or out of them.
   *
   * ONE path for all three ways of asking: the Delete key, the trash on a card's own
   * header (`CanvasNodeDeleteButton`), and Delete in the selection toolbar. Written
   * three times it would have been three answers to "what happens to the edges", "does
   * a locked object go too" and "what is the selection afterwards" — and the keyboard
   * path already answered the second one differently from `arrange`, `align` and the
   * nudge keys, all of which skip a locked object.
   *
   * It reads `nodesRef` rather than `nodes` deliberately: this callback is handed to
   * every open card (`renderThreeDCard`), and a dependency on the board itself would
   * give the cards a new callback, and a new render, on every edit.
   */
  const deleteObjects = useCallback((ids: readonly string[]) => {
    if (!canEdit) return;
    const requested = new Set(ids);
    // A locked object is locked against being moved, resized AND removed — the lock is
    // the one thing standing between a finished board and an accidental drag, and a
    // delete that ignored it would make that promise worth nothing.
    const removable = new Set(nodesRef.current.filter((node) => requested.has(node.id) && canvasPlacementUnlocked(node)).map((node) => node.id));
    if (!removable.size) {
      setNotice(requested.size ? t('noticeDeleteLocked') : t('noticeSelectToDelete'));
      return;
    }
    const before = latestEdges.current, held = latestHeld.current;
    setNodes((current) => withoutDeletedNodes(current, before, removable, held));
    setEdges((current) => current.filter((edge) => !removable.has(edge.source) && !removable.has(edge.target)));
    // The selection lets go of what went, and only of that, by itself (`useBoardSelection`).
    setNotice(t('noticeObjectsDeleted', { count: removable.size }));
  }, [canEdit, latestEdges, latestHeld, nodesRef, setEdges, setNodes, setNotice, t]);
  /** Stable across renders — see above. */
  const deleteNodeFromCard = useCallback((nodeId: string) => deleteObjects([nodeId]), [deleteObjects]);
  const deleteSelection = useCallback(() => deleteObjects(selectionIds()), [deleteObjects, selectionIds]);

  const duplicateObjects = useCallback((requested: readonly string[]) => {
    if (!canEdit) return;
    const ids = new Set(requested);
    if (!ids.size) { setNotice(t('noticeSelectToDuplicate')); return; }
    const idMap = new Map<string, string>();
    const copies = nodes.filter((node) => ids.has(node.id)).map((node) => {
      const id = crypto.randomUUID(); idMap.set(node.id, id);
      return { ...node, id, position: { x: node.position.x + 36, y: node.position.y + 36 }, selected: true, data: { ...node.data, title: `${node.data.title} copy`, resourceId: undefined, systemName: undefined } };
    });
    const copiedEdges = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)).map((edge) => ({ ...edge, id: crypto.randomUUID(), source: idMap.get(edge.source)!, target: idMap.get(edge.target)! }));
    setNodes((current) => { const base = current.map((node) => ({ ...node, selected: false })); return [...base, ...placeAppendedRef.current(base, copies)]; });
    setEdges((current) => [...current, ...copiedEdges]);
    const nextIds = copies.map((node) => node.id); setSelectedIds(nextIds); setSelectedId(nextIds.length === 1 ? nextIds[0] : null);
    setNotice(t('noticeObjectsDuplicated', { count: copies.length }));
  }, [canEdit, edges, nodes, placeAppendedRef, setEdges, setNodes, setNotice, setSelectedId, setSelectedIds, t]);
  const duplicateSelection = useCallback(() => duplicateObjects(selectionIds()), [duplicateObjects, selectionIds]);

  const copyObjects = useCallback((requested: readonly string[]) => {
    const ids = new Set(requested);
    if (!ids.size) { setNotice(t('noticeSelectToCopy')); return; }
    canvasClipboardRef.current = {
      nodes: nodes.filter((node) => ids.has(node.id)).map((node) => ({ ...node, data: { ...node.data } })),
      edges: edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)).map((edge) => ({ ...edge })),
    };
    setNotice(t('noticeObjectsCopied', { count: ids.size }));
  }, [canvasClipboardRef, edges, nodes, setNotice, t]);
  const copySelection = useCallback(() => copyObjects(selectionIds()), [copyObjects, selectionIds]);

  const pasteSelection = useCallback(() => {
    if (!canEdit || !canvasClipboardRef.current) return;
    const idMap = new Map<string, string>();
    const pasted = canvasClipboardRef.current.nodes.map((node) => {
      const id = crypto.randomUUID(); idMap.set(node.id, id);
      return { ...node, id, position: { x: node.position.x + 48, y: node.position.y + 48 }, selected: true, data: { ...node.data, resourceId: undefined, systemName: undefined } };
    });
    const pastedEdges = canvasClipboardRef.current.edges.map((edge) => ({ ...edge, id: crypto.randomUUID(), source: idMap.get(edge.source)!, target: idMap.get(edge.target)! }));
    setNodes((current) => { const base = current.map((node) => ({ ...node, selected: false })); return [...base, ...placeAppendedRef.current(base, pasted)]; }); setEdges((current) => [...current, ...pastedEdges]);
    const ids = pasted.map((node) => node.id); setSelectedIds(ids); setSelectedId(ids.length === 1 ? ids[0] : null); setNotice(t('noticeObjectsPasted', { count: ids.length }));
  }, [canEdit, canvasClipboardRef, placeAppendedRef, setEdges, setNodes, setNotice, setSelectedId, setSelectedIds, t]);

  const alignSelection = useCallback(() => {
    const ids = new Set(selectionIds());
    if (!canEdit || ids.size < 2) { setNotice(t('alignNeedsTwo')); return; }
    // Left-aligning ALONE piles a selected row of objects onto one another, which
    // is what "align" used to do here; the shared primitive spaces the column too.
    const placements = alignCanvasNodesLeft(nodes, ids);
    if (!placements.size) { setNotice(t('alignNeedsTwo')); return; }
    setNodes((current) => current.map((node) => {
      const placement = placements.get(node.id);
      return placement ? { ...node, position: placement } : node;
    }));
    setNotice(t('objectsAligned', { count: placements.size }));
  }, [canEdit, nodes, selectionIds, setNodes, setNotice, t]);

  /**
   * Work on one section alone — a canvas within a canvas.
   *
   * Everything outside the frame is hidden (not removed — see `useFramedBoard`), the
   * viewport fits what is left, and the board is otherwise exactly the board: same
   * palette, same Brain, same undo, same presence. That is the whole difference from
   * the modal editor this replaced, which had its own of each.
   */
  const openFrame = useCallback((frameId: string) => {
    setFrameFocus(frameId);
    setNodePanel(null);
    // After the hidden flags land, or the fit measures the whole board.
    window.setTimeout(() => { camera()?.fit(); }, 0);
  }, [camera, setFrameFocus, setNodePanel]);
  /** Opens a frame that is put away as a chip, at the size it had (`updateNodeData` restores it). */
  const expandFrame = useCallback((frameId: string) => updateNodeData(frameId, { frameCollapsed: false }), [updateNodeData]);
  const exitFrame = useCallback(() => {
    setFrameFocus(null);
    window.setTimeout(() => { camera()?.fit(); }, 0);
  }, [camera, setFrameFocus]);

  const frameSelection = useCallback(() => {
    const ids = new Set(selectionIds());
    const chosen = nodes.filter((node) => ids.has(node.id));
    if (!canEdit || chosen.length < 2) { setNotice(t('noticeSelectTwoForFrame')); return; }
    const left = Math.min(...chosen.map((node) => node.position.x)) - 40;
    const top = Math.min(...chosen.map((node) => node.position.y)) - 70;
    const right = Math.max(...chosen.map((node) => node.position.x + canvasNodeDimensions(node).width)) + 40;
    const bottom = Math.max(...chosen.map((node) => node.position.y + canvasNodeDimensions(node).height)) + 40;
    const frame = newNode('frame', { x: left, y: top }); frame.style = { width: right - left, height: bottom - top }; frame.zIndex = -1;
    frame.data = { ...frame.data, title: 'Grouped objects', framePurpose: 'Organize this related work' };
    setNodes((current) => [frame, ...current.map((node) => ({ ...node, selected: false }))]); setSelectedIds([frame.id]); setSelectedId(frame.id); setScopeMode('frame'); setNotice(t('noticeObjectsFramed', { count: chosen.length }));
  }, [canEdit, nodes, selectionIds, setNodes, setNotice, setScopeMode, setSelectedId, setSelectedIds, t]);

  const toggleObjectsLock = useCallback((requested: readonly string[]) => {
    const ids = new Set(requested); if (!canEdit || !ids.size) return;
    const shouldLock = nodes.some((node) => ids.has(node.id) && canvasPlacementUnlocked(node));
    setNodes((current) => current.map((node) => ids.has(node.id) ? { ...node, ...canvasPlacementFlags(shouldLock), data: { ...node.data, placementLocked: shouldLock } } : node));
    setNotice(t(shouldLock ? 'noticePlacementLocked' : 'noticePlacementUnlocked'));
  }, [canEdit, nodes, setNodes, setNotice, t]);
  const togglePlacementLock = useCallback(() => toggleObjectsLock(selectionIds()), [selectionIds, toggleObjectsLock]);

  const toggleObjectsHidden = useCallback((requested: readonly string[]) => {
    const ids = new Set(requested); if (!canEdit || !ids.size) return;
    const shouldHide = nodes.some((node) => ids.has(node.id) && node.data.placementHidden !== true);
    setNodes((current) => current.map((node) => ids.has(node.id) ? { ...node, hidden: shouldHide, data: { ...node.data, placementHidden: shouldHide } } : node));
    if (shouldHide) { setSelectedId(null); setSelectedIds([]); }
    setNotice(t(shouldHide ? 'noticeObjectsHidden' : 'noticeObjectsShown'));
  }, [canEdit, nodes, setNodes, setNotice, setSelectedId, setSelectedIds, t]);
  const toggleHidden = useCallback(() => toggleObjectsHidden(selectionIds()), [selectionIds, toggleObjectsHidden]);

  /** Keeps the name of a System on one object of it (`systemNameOf` says which one's counts). It is that object's content, so nobody else may be editing it: false when it was refused. */
  const nameSystem = useCallback((carrierId: string, name: string): boolean => {
    if (!canEdit) return false;
    if (heldByOthers?.has(carrierId)) { setNotice(t('noticeObjectLocked')); return false; }
    setNodes((current) => current.map((node) => node.id === carrierId ? { ...node, data: { ...node.data, systemName: name } } : node));
    return true;
  }, [canEdit, heldByOthers, setNodes, setNotice, t]);

  const moveIntoFrame = useCallback((ids: readonly string[], frameId: string) => {
    if (!canEdit) return;
    const into = moveNodesIntoFrame(nodes, ids, frameId, framedBoardRef.current.memberIdsOf);
    if (!into.moved.length) return;
    setNodes(into.nodes);
    setNotice(t('noticeMovedIntoFrame', { count: into.moved.length, title: creationObjectName(nodes.find((node) => node.id === frameId)!.data) }));
  }, [canEdit, framedBoardRef, nodes, setNodes, setNotice, t]);
  return { selectionIds, duplicateObjects, copyObjects, toggleObjectsLock, toggleObjectsHidden, nameSystem, moveIntoFrame, redo, undo, deleteObjects, duplicateSelection, copySelection, pasteSelection, openFrame, expandFrame, deleteNodeFromCard, alignSelection, frameSelection, togglePlacementLock, toggleHidden, deleteSelection, exitFrame };
}
