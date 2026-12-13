import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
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
  initialPrompt: string | null | undefined;
  stageActive: boolean;
  /** The way OUT of this board on a phone; absent when the host has no library to go back to. */
  onExitToLibrary: (() => void) | undefined;
  /** Workspace and project controls supplied by the web shell for the desktop header. */
  workspaceSwitcher: ReactNode;
}

const CanvasHostContext = createContext<CanvasHostValue | null>(null);

/** The raw provider, for a test that already holds the value. */
export const CanvasHostValueProvider = CanvasHostContext.Provider;

export function CanvasHostProvider({ hostSurfaces, initialSurface, initialFocusId, initialPrompt, stageActive, onExitToLibrary, workspaceSwitcher, children }: CanvasHostValue & { children: ReactNode }) {
  const value = useMemo(
    () => ({ hostSurfaces, initialSurface, initialFocusId, initialPrompt, stageActive, onExitToLibrary, workspaceSwitcher }),
    [hostSurfaces, initialFocusId, initialPrompt, initialSurface, onExitToLibrary, stageActive, workspaceSwitcher],
  );
  return <CanvasHostContext.Provider value={value}>{children}</CanvasHostContext.Provider>;
}

export function useCanvasHost(): CanvasHostValue {
  const value = useContext(CanvasHostContext);
  if (!value) throw new Error('useCanvasHost must be read inside CanvasHostProvider');
  return value;
}
