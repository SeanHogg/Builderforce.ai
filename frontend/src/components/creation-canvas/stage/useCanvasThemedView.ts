/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useMemo } from 'react';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import shellStyles from '../CreationCanvas.module.css';

/**
 * The view the World's ONE object panel draws, carrying the canvas palette (`.canvasPortal`) with it: the panel's full screen is
 * drawn on <body>, outside `.canvasShell`, where no `--canvas-*` variable is defined. Undefined while nothing is open.
 */
export function useCanvasThemedView(view: ObjectViewModel | undefined): ObjectViewModel | undefined {
  return useMemo(() => view && { ...view, themeClass: shellStyles.canvasPortal }, [view]);
}
