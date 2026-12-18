/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { createElement, useCallback, useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import { canvasSurfaceDefinition, type CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useContributedSurfaceActions } from '../canvasSurfaceActions';
import { creationObjectName } from '../creationObjectRegistry';
import { useLatestRef } from '../hooks/useLatestRef';
import type { CreationNodeData } from '../types';
import panelStyles from '../styles/worldPanel.module.css';

export interface SurfacePanelViewInput {
  title: string;
  body: ReactNode;
  onClose: () => void;
  /** The surface's contributed controls (`useCanvasSurfaceActions`), e.g. Insights' days window or Ideas' Prove it. */
  controls?: ReactNode;
  /** The surface's contributed status. */
  status?: ReactNode;
  /** Renames the object the panel shows; absent where it cannot be renamed (the title is then plain). */
  onRename?: ((title: string) => void) | undefined;
  /** A host-kept surface (the Board's React Flow tree) is laid over the panel's empty page frame instead of being its body. */
  bodySlot?: ((frame: HTMLElement | null) => void) | undefined;
}

/**
 * A surface opened in the World as its ONE object panel's model: the panel's header (its title, Full screen and the X) over the
 * surface itself as the body, filling the rest. Not a page, so no address row, device switch or foot (`chromeless`); the
 * surface's contributed controls and status ride the panel's slim bar (`toolbar`, `status`), the bar the flat board's row
 * would otherwise carry. Pure, so the mapping is pinned without a canvas.
 */
export function surfacePanelView({ title, body, onClose, controls, status, onRename, bodySlot }: SurfacePanelViewInput): ObjectViewModel {
  return {
    title, body, onClose, running: false, runnable: false, chromeless: true,
    ...(controls != null && { toolbar: controls }),
    ...(status != null && { status }),
    ...(onRename && { onRename }),
    ...(bodySlot && { bodySlot }),
  };
}

/**
 * The open surface's panel model while the World draws it (`body` is the surface, null while none is open), else undefined. An
 * object-scoped surface is titled by its object; a board surface by its own name (`creationCanvas.surface.<id>.label`).
 */
export function useSurfacePanelView({ surface, body, bodySlot, object, onClose, onRename }: {
  surface: CanvasSurfaceId;
  body: ReactNode;
  /** The panel's page frame setter for a host-kept surface (the Board); when given, the panel opens with no `body`. */
  bodySlot?: ((frame: HTMLElement | null) => void) | undefined;
  object: Pick<CreationNodeData, 'kind' | 'title'> | null | undefined;
  onClose: () => void;
  /** Renames the open object; only an object-scoped surface forwards it (a board surface's name is a fixed label). */
  onRename?: ((title: string) => void) | undefined;
}): ObjectViewModel | undefined {
  const t = useTranslations('creationCanvas');
  const { controls, status } = useContributedSurfaceActions();
  // The canvas's exit is rebuilt every render; the panel gets one stable close that always runs the latest.
  const latestClose = useLatestRef(onClose);
  const close = useCallback(() => latestClose.current(), [latestClose]);
  const objectScoped = canvasSurfaceDefinition(surface).scope === 'object' && object != null;
  const rename = objectScoped ? onRename : undefined;
  const title = objectScoped && object
    ? creationObjectName(object)
    : t(`surface.${surface}.label` as 'surface.graph.label');
  // The surface sits in the panel-body wrapper, which drops its stage-sized offsets so it fills the panel (`worldPanel.module.css`).
  return useMemo(() => {
    if (bodySlot) return surfacePanelView({ title, onClose: close, controls, status, onRename: rename, body: null, bodySlot });
    return body == null ? undefined : surfacePanelView({
      title, onClose: close, controls, status, onRename: rename,
      body: createElement('div', { className: panelStyles.panelBody, 'data-testid': 'world-panel-body' }, body),
    });
  }, [body, bodySlot, title, close, controls, status, rename]);
}
