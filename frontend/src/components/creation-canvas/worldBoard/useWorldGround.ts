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
import { useCanvasGraph, useCanvasI18nSlice } from '../canvasBoardSlices';
import type { CreationFlowNode } from '../CreationNode';
import { useBoardPlace } from './boardPlace';
import { groundObjectOf, type GroundObject } from './worldObjects';

type Place = { id: string; landmark: AgentWorldLandmark };

/**
 * The board's objects as the World stands them: the ones on show, and a placement (`object`) for each place that is one. They are
 * the board AS DRAWN (`framedBoard`): live facts folded in, and what a collapsed or an unfocused frame holds put away.
 */
export function useWorldGround() {
  const { nodes: stored } = useCanvasGraph();
  const view = useCanvasActionGroup('view') as CanvasActions['view'] | undefined;
  const drawn = view?.framedBoard?.nodes;
  const { theme } = useTheme();
  const nodes = useMemo(() => (drawn ? drawn.filter((node) => node.hidden !== true) : stored.filter((node) => node.hidden !== true && node.data.placementHidden !== true)), [drawn, stored]);
  const { t } = useCanvasI18nSlice();
  // A node is replaced when it changes, so an untouched one keeps its placement; ink colours are read again in the other theme, and
  // the words in the other language.
  // All of them stand elsewhere once their session's area is known or moved.
  const { origin } = useBoardPlace();
  const placed = useMemo(() => ({ theme, t, origin, cache: new WeakMap<CreationFlowNode, GroundObject | null>() }).cache, [origin, t, theme]);
  const standOnGround = useCallback(<P extends Place>(places: readonly P[]): (P & { object?: WorldObjectPlacement })[] => {
    const shown = new Map(nodes.map((node) => [objectPlaceId(node.id), node]));
    const away = new Set(stored.map((node) => objectPlaceId(node.id)).filter((id) => !shown.has(id)));
    return places.flatMap((place) => {
      const node = shown.get(place.id);
      if (!node) return away.has(place.id) ? [] : [place];
      if (!placed.has(node)) placed.set(node, groundObjectOf(node, resolveExportColor, (name) => t('node.pendingRemoval', { name }), origin));
      const ground = placed.get(node);
      return ground ? [{ ...place, ...ground }] : [place];
    });
  }, [nodes, origin, placed, stored, t]);
  return { nodes, standOnGround };
}
