import { useMemo, type ReactNode } from 'react';
import type { WorkspaceReading } from '@/lib/workspaceViews';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { createRequiredContext } from './canvasSliceContext';
import type { CanvasSurfaceNodes } from './CanvasSurfaceRouter';

/**
 * WHAT THE EMBEDDING PAGE HANDS THE CANVAS — the only true host inputs: the entry it asked for (a focus, a prompt, a surface),
 * whether the stage is on screen, the surfaces it implements itself, and the controls it draws around the board (the way
 * out, the workspace switcher). Published once, above every provider that reads it; nothing else is carried by props.
 */
export interface CanvasHostValue {
  hostSurfaces: CanvasSurfaceNodes | undefined;
  initialSurface: CanvasSurfaceId | undefined;
  initialFocusId: string | null | undefined;
  /** Which opening asked for `initialFocusId`; another number selects the same object again. */
  focusRequest?: number | undefined;
  initialPrompt: string | null | undefined;
  initialStarter?: 'designer';
  initialReading?: WorkspaceReading;
  stageActive: boolean;
  /** The way OUT of this board on a phone; absent when the host has no library to go back to. */
  onExitToLibrary: (() => void) | undefined;
  /** Workspace and project controls supplied by the web shell for the desktop header. */
  workspaceSwitcher: ReactNode;
}

/** The raw provider, for a test that already holds the value. */
export const [CanvasHostValueProvider, useCanvasHost] = createRequiredContext<CanvasHostValue>('useCanvasHost', 'CanvasHostProvider');

export function CanvasHostProvider({ hostSurfaces, initialSurface, initialFocusId, focusRequest, initialPrompt, initialStarter, initialReading, stageActive, onExitToLibrary, workspaceSwitcher, children }: CanvasHostValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ hostSurfaces, initialSurface, initialFocusId, focusRequest, initialPrompt, initialStarter, initialReading, stageActive, onExitToLibrary, workspaceSwitcher }),
    [focusRequest, hostSurfaces, initialFocusId, initialPrompt, initialReading, initialStarter, initialSurface, onExitToLibrary, stageActive, workspaceSwitcher],
  );
  return <CanvasHostValueProvider value={value}>{children}</CanvasHostValueProvider>;
}
