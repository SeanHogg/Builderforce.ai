/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback, useMemo } from 'react';
import type { AgentWorldLandmark, WorldObjectPlacement } from '@builderforce/knowledge-graph-view';
import { resolveExportColor } from '@/lib/creation/exportColors';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { useTheme } from '@/lib/useTheme';
import type { CanvasActions } from '../canvasActionsContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasGraph } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import { groundObjectOf, type GroundObject } from './worldObjects';

type Place = { id: string; landmark: AgentWorldLandmark };

/** The objects the board is not showing now: hidden ones, and what a collapsed or an unfocused frame holds. */
function useHiddenIds(nodes: readonly CreationFlowNode[]): ReadonlySet<string> {
  const view = useCanvasActionGroup('view') as CanvasActions['view'] | undefined;
  const framed = view?.framedBoard?.nodes;
  return useMemo(
    () => new Set((framed ? framed.filter((node) => node.hidden === true) : nodes.filter((node) => node.hidden === true || node.data.placementHidden === true)).map((node) => node.id)),
    [framed, nodes],
  );
}

/** The board's objects as the World stands them: the ones on show, and a placement (`object`) for each place that is one. */
export function useWorldGround() {
  const { nodes: all } = useCanvasGraph();
  const hidden = useHiddenIds(all);
  const { theme } = useTheme();
  const nodes = useMemo(() => (hidden.size ? all.filter((node) => !hidden.has(node.id)) : all), [all, hidden]);
  // A node is replaced when it changes, so an untouched one keeps its placement; ink colours are read again in the other theme.
  const placed = useMemo(() => ({ theme, cache: new WeakMap<CreationFlowNode, GroundObject | null>() }).cache, [theme]);
  const standOnGround = useCallback(<P extends Place>(places: readonly P[]): (P & { object?: WorldObjectPlacement })[] => {
    const byPlace = new Map(all.map((node) => [objectPlaceId(node.id), node]));
    return places.flatMap((place) => {
      const node = byPlace.get(place.id);
      if (!node) return [place];
      if (hidden.has(node.id)) return [];
      if (!placed.has(node)) placed.set(node, groundObjectOf(node, resolveExportColor));
      const ground = placed.get(node);
      return ground ? [{ ...place, ...ground }] : [place];
    });
  }, [all, hidden, placed]);
  return { nodes, standOnGround };
}
