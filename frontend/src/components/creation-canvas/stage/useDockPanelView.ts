/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { createElement, useMemo } from 'react';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import panelStyles from '../styles/worldPanel.module.css';
import { CanvasDockContent } from './CanvasDockContent';
import { surfacePanelView } from './useSurfacePanelView';

/**
 * A connector dock (Files, Outline, Environments, Miro, Social, Paid media) opened from its own landmark in the World: the dock's own
 * panel as the body of the World's ONE object panel, titled with the dock's name. Undefined while no dock is open (`title`
 * null). The body is the same `CanvasDockContent` that mounts beside the board only while the World is not the
 * stage (`useWorldOnStage`); it reads the open dock itself.
 */
export function useDockPanelView(title: string | null, onClose: () => void): ObjectViewModel | undefined {
  return useMemo(() => (title == null ? undefined : surfacePanelView({
    title,
    onClose,
    body: createElement('div', { className: `${panelStyles.panelBody} ${panelStyles.dockBody}`, 'data-testid': 'world-dock-body' },
      createElement(CanvasDockContent, { inPlace: true })),
  })), [title, onClose]);
}
