/*
 * No `'use client'`: a hook, imported only from inside the canvas's and the World page's client boundaries.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { SURFACE_LANDMARKS, type AgentWorldLandmark, type CanvasDockKey } from '@builderforce/knowledge-graph-view';
import { boardCanvasSurfaces, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CANVAS_DOCKS, useCanvasDockTitle } from '../canvasDocks';

/** A place that stands in the World whichever board is open, and when none is. */
export interface EveryWorldPlace {
  id: string;
  title: string;
  landmark: AgentWorldLandmark;
}

export interface EveryWorldPlaces {
  /** One for each surface that reads a whole session. */
  surfaces: readonly (EveryWorldPlace & { surface: CanvasSurfaceId })[];
  /** One for each connector dock: a dock's id is its landmark. */
  docks: readonly (EveryWorldPlace & { dock: CanvasDockKey })[];
}

/**
 * THE list of them, for the whole World and for a board's alike, so the same World stands on both. `reading`: the one the World is now.
 * `chatBeside`: a host that draws the World keeps its conversations beside it, as its own place.
 */
export function useEveryWorldPlaces(reading: CanvasSurfaceId, chatBeside = false): EveryWorldPlaces {
  const t = useTranslations('creationCanvas');
  const dockTitle = useCanvasDockTitle();
  return useMemo(() => ({
    surfaces: boardCanvasSurfaces().filter(({ id }) => id !== reading && !(chatBeside && id === 'chat'))
      .map(({ id }) => ({ id: 'canvas:' + id, surface: id, title: t(`surface.${id}.label` as 'surface.chat.label'), landmark: SURFACE_LANDMARKS[id] })),
    docks: CANVAS_DOCKS.map(({ id }) => ({ id: 'dock:' + id, dock: id, title: dockTitle(id), landmark: id })),
  }), [chatBeside, dockTitle, reading, t]);
}
