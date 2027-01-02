/*
 * No `'use client'`: a table and a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { CANVAS_DOCK_IDS, type CanvasDockKey } from '@builderforce/knowledge-graph-view';
import type { IconName } from '@/components/ui/Icon';

/** Where the board menu (`CanvasBoardMenuBody`) offers a dock: the view tools row, the create list, or the connected sources. */
export type CanvasDockMenuGroup = 'view' | 'create' | 'connected';

export interface CanvasDockDef {
  /** Full catalog key of the dock's name (its landmark's name in the World, its menu label). */
  titleKey: 'creationCanvas.files.title' | 'creationCanvas.canvasOutline' | 'environments.title'
    | 'creationCanvas.miro.title' | 'creationCanvas.social.title' | 'canvas.ads.title';
  /** The menu's glyph: a registry icon name, or a legacy glyph the icon registry translates. */
  icon: { name: IconName } | { source: string };
  menu: CanvasDockMenuGroup;
  /** Errands against a connected account: opening one goes through the account gate first. */
  needsAccount: boolean;
}

/**
 * THE one frontend table of the canvas's connector docks, keyed by the shared dock list (`CANVAS_DOCK_IDS`, whose order is
 * `CANVAS_DOCKS`'s order). The World (`everyWorldPlaces`) and the board menu (`CanvasBoardMenuBody`) both read it.
 */
export const CANVAS_DOCK_DEFS: Readonly<Record<CanvasDockKey, CanvasDockDef>> = {
  files: { titleKey: 'creationCanvas.files.title', icon: { name: 'canvas-files' }, menu: 'view', needsAccount: false },
  outline: { titleKey: 'creationCanvas.canvasOutline', icon: { name: 'accessible-outline' }, menu: 'view', needsAccount: false },
  environments: { titleKey: 'environments.title', icon: { source: '▶' }, menu: 'create', needsAccount: false },
  miro: { titleKey: 'creationCanvas.miro.title', icon: { name: 'canvas-miro' }, menu: 'connected', needsAccount: true },
  social: { titleKey: 'creationCanvas.social.title', icon: { name: 'canvas-social' }, menu: 'connected', needsAccount: true },
  ads: { titleKey: 'canvas.ads.title', icon: { name: 'canvas-ads' }, menu: 'connected', needsAccount: true },
};

/** Every dock with its id, in the shared dock order. */
export const CANVAS_DOCKS: ReadonlyArray<CanvasDockDef & { id: CanvasDockKey }> = CANVAS_DOCK_IDS.map((id) => ({ id, ...CANVAS_DOCK_DEFS[id] }));

/** The docks one menu group offers, in the shared dock order. */
export function canvasDocksIn(group: CanvasDockMenuGroup) {
  return CANVAS_DOCKS.filter((dock) => dock.menu === group);
}

/**
 * THE one gate on opening a dock: a dock against a connected account asks `allow` (the session's account gate, which
 * explains itself when it refuses) first; every other dock just opens. Returns whether it opened.
 */
export function openCanvasDock(id: CanvasDockKey, title: string, allow: (title: string) => boolean, open: (id: CanvasDockKey) => void): boolean {
  if (CANVAS_DOCK_DEFS[id].needsAccount && !allow(title)) return false;
  open(id);
  return true;
}

/** A dock's translated name. */
export function useCanvasDockTitle(): (id: CanvasDockKey) => string {
  const t = useTranslations();
  return useCallback((id: CanvasDockKey) => t(CANVAS_DOCK_DEFS[id].titleKey), [t]);
}
