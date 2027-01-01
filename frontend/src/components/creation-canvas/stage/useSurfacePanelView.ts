/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { createElement, Fragment, useCallback, useMemo, type ReactNode } from 'react';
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
  /** The open object's own tools (`useObjectChrome`), beside the surface's controls. */
  tools?: ReactNode;
  /** The surface's contributed status. */
  status?: ReactNode;
  /** Renames the object the panel shows; absent where it cannot be renamed (the title is then plain). */
  onRename?: ((title: string) => void) | undefined;
}

/** A row of the panel with the open object's tools after what is already in it. */
export function withTools(row: ReactNode, tools: ReactNode): ReactNode {
  if (tools == null) return row;
  return row == null ? tools : createElement(Fragment, null, row, tools);
}

/**
 * A surface opened in the World as its ONE object panel's model: the panel's header (its title, Full screen and the X) over the
 * surface itself as the body, filling the rest. Not a page, so no address row, device switch or foot (`chromeless`); the
 * surface's contributed controls and status ride the panel's slim bar (`toolbar`, `status`).
 * Pure, so the mapping is pinned without a canvas.
 */
export function surfacePanelView({ title, body, onClose, controls, tools, status, onRename }: SurfacePanelViewInput): ObjectViewModel {
  const toolbar = withTools(controls, tools);
  return {
    title, body, onClose, running: false, runnable: false, chromeless: true,
    ...(toolbar != null && { toolbar }),
    ...(status != null && { status }),
    ...(onRename && { onRename }),
  };
}

/**
 * The open surface's panel model while the World draws it (`body` is the surface, null while none is open), else undefined. An
 * object-scoped surface is titled by its object; a board surface by its own name (`creationCanvas.surface.<id>.label`).
 */
export function useSurfacePanelView({ surface, body, object, tools, onClose, onRename }: {
  surface: CanvasSurfaceId;
  body: ReactNode;
  object: Pick<CreationNodeData, 'kind' | 'title'> | null | undefined;
  tools?: ReactNode;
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
    : t(`surface.${surface}.label` as 'surface.chat.label');
  // The surface sits in the panel-body wrapper, which drops its stage-sized offsets so it fills the panel (`worldPanel.module.css`).
  return useMemo(() => (body == null ? undefined : surfacePanelView({
    title, onClose: close, controls, tools, status, onRename: rename,
    body: createElement('div', { className: panelStyles.panelBody, 'data-testid': 'world-panel-body' }, body),
  })), [body, title, close, controls, tools, status, rename]);
}
