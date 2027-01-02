/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { NodeChange } from '@/domains/canvas/domain/boardGraph';
import { GROUND_PER_PX, groundCentreToBoard, groundToBoard, groundToBoardLength, type WorldEditing } from '@builderforce/knowledge-graph-view';
import { beginStrokePath, endStrokePath, eraserRadius, extendStrokePath, STROKE_MIN_POINT_DISTANCE } from '@/lib/canvasDrawing';
import { nodeIdOfPlace, objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { resolveExportColor } from '@/lib/creation/exportColors';
import { useTheme } from '@/lib/useTheme';
import { useCanvasActionGroup, type CanvasActions } from '../canvasActionsContext';
import { useCanvasDrawingSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasSelection } from '../canvasBoardSlices';
import { carriedNodesOf } from '../canvasCarriedNodes';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { canvasNodeDimensions, canvasPlacementUnlocked } from '../creationCanvasLayout';
import type { CreationFlowNode } from '../CreationNode';
import { useLatestRef } from '../hooks/useLatestRef';
import { useBoardCamera } from '../boardCamera';
import { usePhaseFocusIds } from '../phase/usePhaseFocusIds';
import { useBoardPlace } from './boardPlace';
import { useConnectTool } from './useConnectTool';
import { useObjectConnection } from './useObjectConnection';
import { useToolEscape } from './useToolEscape';
import { useWorldCamera } from './useWorldCamera';
import { cardResizeChange, groundEdges, inkOf } from './worldObjects';

const NO_MEMBERS = () => [];
const nodeIds = (placeIds: readonly string[]) => placeIds.flatMap((id) => nodeIdOfPlace(id) ?? []);

/** What an armed placing and the pen in hand are to the World: the board's own state and writers, in ground units. */
function useWorldTools(): Pick<WorldEditing, 'placing' | 'pen' | 'gesture'> {
  const interaction = useCanvasActionGroup('interaction') as CanvasActions['interaction'] | undefined;
  const intake = useCanvasActionGroup('intake') as CanvasActions['intake'] | undefined;
  const { drawing, canvasGesture } = useCanvasDrawingSlice();
  const { t } = useCanvasI18nSlice();
  const { canEdit } = useCanvasSessionFacts();
  const { theme } = useTheme();
  const { origin } = useBoardPlace();
  const { placing: waiting, placeChoiceAt, cancelPlacing } = intake ?? {};
  const commitStroke = interaction?.commitStroke;
  const placing = useMemo<WorldEditing['placing']>(() => (waiting && placeChoiceAt && cancelPlacing ? {
    name: waiting.title ?? t(`object.${waiting.kind}`), width: waiting.size.width * GROUND_PER_PX, depth: waiting.size.height * GROUND_PER_PX,
    at: (x, z) => { cancelPlacing(); placeChoiceAt(waiting.choice, groundCentreToBoard({ x, z }, waiting.size, origin)); },
    cancel: cancelPlacing,
  } : null), [cancelPlacing, origin, placeChoiceAt, t, waiting]);
  // An object still waiting when the World is left is not waiting when it is back.
  useEffect(() => cancelPlacing, [cancelPlacing]);
  const pen = useMemo<WorldEditing['pen']>(() => {
    if (!drawing || !canEdit || !commitStroke) return null;
    const ink = drawing.tool === 'eraser' ? { width: eraserRadius(drawing.width) * 2, opacity: 0.35 } : inkOf(drawing);
    return {
      colour: resolveExportColor(drawing.color), width: ink.width * GROUND_PER_PX, opacity: ink.opacity,
      stroke: ([first, ...rest]) => {
        if (!first) return;
        const path = { current: [] as { x: number; y: number }[] };
        beginStrokePath(path, groundToBoard(first, origin));
        for (const point of rest) extendStrokePath(path, groundToBoard(point, origin), STROKE_MIN_POINT_DISTANCE);
        commitStroke(endStrokePath(path));
      },
    };
    // The pen's colour is a theme token: it is read again in the other theme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, commitStroke, drawing, origin, theme]);
  return { placing, pen, gesture: canvasGesture === 'select' ? 'select' : 'pan' };
}

/**
 * The board's editing, as the World's port (`WorldEditing`): the ONE selection, the ONE change path (so undo, offline and
 * collaboration keep working) and the ONE connection rule. Undefined where the board publishes no actions: the World then only
 * shows and opens its places. `highlighted`: the objects a search found, ringed instead of the phase's own.
 */
export function useWorldEditing(nodes: readonly CreationFlowNode[], { people, sign, highlighted }: Pick<WorldEditing, 'people' | 'sign'> & { highlighted?: ReadonlySet<string> | null } = {}): WorldEditing | undefined {
  const interaction = useCanvasActionGroup('interaction') as CanvasActions['interaction'] | undefined;
  const editing = useCanvasActionGroup('editing') as CanvasActions['editing'] | undefined;
  const view = useCanvasActionGroup('view') as CanvasActions['view'] | undefined;
  const { nodes: all } = useCanvasGraph();
  const { selectedIds, selectedId, setSelectedId, setSelectedIds } = useCanvasSelection();
  const { canEdit } = useCanvasSessionFacts();
  const tools = useWorldTools();
  useToolEscape();
  const keepView = useLatestRef(interaction?.onViewportChange), forgetKept = useLatestRef(interaction?.forgetViewport);
  const forgetView = useCallback(() => forgetKept.current?.(), [forgetKept]);
  const onCamera = useWorldCamera(nodes, forgetView);
  const memberIdsOf = view?.framedBoard?.memberIdsOf ?? NO_MEMBERS;
  const focus = usePhaseFocusIds(nodes);
  const edges = useMemo(() => groundEdges(view?.framedBoard?.edges ?? [], focus.out), [focus.out, view?.framedBoard?.edges]);
  const marked = useMemo(() => [...(highlighted ?? focus.in)].map(objectPlaceId), [focus.in, highlighted]);
  const camera = useBoardCamera();
  // The World tells only of a person's own moves.
  const onView = useCallback(() => { const at = camera()?.viewport(); if (at) keepView.current?.({ ...at, own: true }); }, [camera, keepView]);
  const chosen = useMemo(() => (selectedIds.length ? selectedIds : selectedId ? [selectedId] : []), [selectedId, selectedIds]);
  const selected = useMemo(() => chosen.map(objectPlaceId), [chosen]);
  const { origin } = useBoardPlace();
  const latest = useLatestRef({ all, chosen });
  const change = interaction?.onCanvasNodesChange;

  const select = useCallback<WorldEditing['select']>((places, how) => {
    const { all: now, chosen: before } = latest.current;
    const ids = nodeIds(places);
    const named = new Set(ids), held = new Set(before);
    const next = how === 'only' ? ids : how === 'add' ? [...new Set([...before, ...ids])]
      : [...before.filter((id) => !named.has(id)), ...ids.filter((id) => !held.has(id))];
    setSelectedIds(next);
    setSelectedId(next.length === 1 ? next[0]! : null);
    // Each node carries its own flag too: the two must say the same.
    const on = new Set(next);
    const changes = now.filter((node) => (node.selected === true) !== on.has(node.id)).map<NodeChange<CreationFlowNode>>((node) => ({ type: 'select', id: node.id, selected: on.has(node.id) }));
    if (changes.length) change?.(changes);
  }, [change, latest, setSelectedId, setSelectedIds]);

  const expandFrame = editing?.expandFrame, nameSystem = editing?.nameSystem;
  const arrange = useMemo<Pick<WorldEditing, 'move' | 'resize' | 'carried' | 'expand' | 'nameSystem'>>(() => {
    // `origin` by value: the World draws later than the board renders, and what it says of the ground is of the places this came with.
    const nodeOf = (place: string) => latest.current.all.find((node) => objectPlaceId(node.id) === place);
    return {
      move: (moves) => {
        const standing = new Map(latest.current.all.map((node) => [objectPlaceId(node.id), node]));
        const changes = moves.flatMap<NodeChange<CreationFlowNode>>(({ id, x, z }) => {
          const node = standing.get(id);
          return node && canEdit && canvasPlacementUnlocked(node) ? [{ type: 'position', id: node.id, position: groundCentreToBoard({ x, z }, canvasNodeDimensions(node), origin), dragging: false }] : [];
        });
        if (changes.length) change?.(changes);
      },
      resize: (id, size) => {
        const node = nodeOf(id);
        const resized = node && canEdit && cardResizeChange(node, { width: groundToBoardLength(size.width), height: groundToBoardLength(size.depth) });
        if (!node || !resized) return;
        const { x, z } = size;
        // A far or left side moved: the corner moves with the size, as one change, so one undo takes back both.
        const cornerOf = (made: { width: number; height: number }) => (x !== undefined && z !== undefined ? groundCentreToBoard({ x, z }, made, origin) : null);
        // A drawing is made anew with its marks, and takes its corner along in that.
        if (resized.type === 'replace') {
          change?.([{ ...resized, item: { ...resized.item, position: cornerOf(canvasNodeDimensions(resized.item)) ?? resized.item.position } }]);
          return;
        }
        const corner = resized.type === 'dimensions' && resized.dimensions ? cornerOf(resized.dimensions) : null;
        change?.(corner ? [{ type: 'position', id: node.id, position: corner, dragging: false }, resized] : [resized]);
      },
      ...(expandFrame && canEdit && { expand: (id: string) => { const node = nodeOf(id); if (node) expandFrame(node.id); } }),
      ...(nameSystem && canEdit && { nameSystem: (place: string, name: string) => { const node = nodeOf(place); return node ? nameSystem(node.id, name) : false; } }),
      carried: (ids) => [...new Set(nodeIds(ids).flatMap(carriedNodesOf(latest.current.all, memberIdsOf)))].map(objectPlaceId),
    };
  }, [canEdit, change, expandFrame, latest, memberIdsOf, nameSystem, origin]);

  const connection = useObjectConnection();
  const connections = useMemo<Pick<WorldEditing, 'connectable' | 'canConnect' | 'connect'>>(() => ({
    connectable: connection.offered,
    canConnect: (from, to) => { const source = nodeIdOfPlace(from), target = nodeIdOfPlace(to); return source !== null && target !== null && connection.can(source, target); },
    connect: (from, to, outlet) => { const source = nodeIdOfPlace(from), target = nodeIdOfPlace(to); if (source !== null && target !== null) connection.connect(source, target, outlet); },
  }), [connection]);
  const connecting = useConnectTool(select);

  const actions = useCallback<WorldEditing['actions']>((place) => {
    const id = nodeIdOfPlace(place);
    const node = id && latest.current.all.find((one) => one.id === id);
    if (!node || !editing?.copyObjects) return {};
    const ids = latest.current.chosen.includes(node.id) ? latest.current.chosen : [node.id];
    const copy = () => editing.copyObjects(ids);
    if (!canEdit) return { copy };
    return {
      lock: () => editing.toggleObjectsLock(ids),
      hide: () => editing.toggleObjectsHidden(ids),
      duplicate: () => editing.duplicateObjects(ids),
      copy,
      ...(canvasPlacementUnlocked(node) && { delete: () => editing.deleteObjects(ids) }),
    };
  }, [canEdit, editing, latest]);

  return useMemo(() => (change ? { editable: canEdit, selected, select, edges, ...arrange, ...connections, connecting, actions, ...tools, onCamera, onView, marked, people, sign } : undefined),
    // `tools` is rebuilt each render: its three values are what it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, arrange, canEdit, change, connecting, connections, edges, marked, onCamera, onView, people, select, selected, sign, tools.gesture, tools.pen, tools.placing]);
}
