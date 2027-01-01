import type { CSSProperties, ReactNode } from 'react';
import { CanvasPhaseProvider } from '../phase/CanvasPhaseContext';
import { useCanvasRefsSlice, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup, useCanvasSites } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDisplaySlice, useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import styles from '../CreationCanvas.module.css';

/** No box of its own, and no bands to keep clear: there is no prompt, no Brain dock and no header of the canvas's. */
const IN_HOST_WORLD = { display: 'contents', '--composer-space': '0px', '--canvas-top-chrome-space': '0px', '--brain-dock-left': '0px', '--brain-dock-right': '0px' } as CSSProperties;

/**
 * The canvas's outermost box — every floating piece of chrome and the board are its children. It reads everything else itself: the
 * element ref, fullscreen, whether an embedding host (VS Code) supplies the surfaces (so the desktop chrome stays at any width), the
 * lens (published to the stylesheet as `data-lens` — the bands and insets a lens changes are CSS, not branches here), the Brain dock's
 * edge and the width it reserves, and the canvas's phase (published to everything inside through `CanvasPhaseContext` and to the
 * stylesheet as `data-phase`).
 */
export function CanvasShell({ children }: { children: ReactNode }) {
  const { hostSurfaces } = useCanvasHost();
  const { lens } = useCanvasSessionFacts();
  const { shellRef } = useCanvasRefsSlice();
  const { setSurface, phase: currentPhase, setPhase, phaseReadiness } = useCanvasSurfaceSlice();
  const { fullscreen } = useSessionDisplaySlice();
  const { brainDock } = useSessionDockSlice();
  const { publishSite } = useCanvasSites();
  const { cardsEditable } = useCanvasSync();
  const { brainDockReserved } = useCanvasActionGroup('brain');
  const { startCanvasTurn } = useCanvasActionGroup('turns');
  const { appendAtCenter } = useCanvasActionGroup('intake');
  const inHostWorld = useHostWorldPorts() !== null;
  const hosted = !!hostSurfaces;
  const brainDockSide = brainDock.side;
  const phase = { phase: currentPhase, setPhase, readiness: phaseReadiness, askBrain: startCanvasTurn, publishApp: publishSite, appendAtCenter: cardsEditable ? appendAtCenter : null, openSurface: setSurface };
  // THE SHELL PUBLISHES THE PHASE, twice: to the stylesheet as `data-phase` (the lens ring,
  // the ghost card and the path card read `--canvas-phase-hue` off it) and to every piece of
  // chrome and surface inside it as `CanvasPhaseContext` — so nothing threads it as a prop.
  const left = brainDockSide === 'left' ? brainDockReserved : 0;
  const right = brainDockSide === 'right' ? brainDockReserved : 0;
  // A host that draws the World itself has its own box, header and prompt: the shell is then only the canvas's palette.
  if (inHostWorld) return <CanvasPhaseProvider {...phase}><div ref={shellRef} className={styles.canvasPortal} data-canvas-shell="" data-host="editor" data-lens={lens} data-phase={phase.phase} style={IN_HOST_WORLD}>{children}</div></CanvasPhaseProvider>;
  return <CanvasPhaseProvider {...phase}><div
      ref={shellRef}
      className={`${styles.canvasShell} app-full-height`}
      data-fullscreen={fullscreen ? 'true' : 'false'}
      data-canvas-shell=""
      data-host={hosted ? 'editor' : undefined}
      data-lens={lens}
      data-phase={phase.phase}
      style={{
        // The dock owns one edge of the board; every other floating panel is pushed in
        // by exactly its width so nothing can ever sit underneath it.
        //
        // Declared on the SHELL rather than on the board, which is where it used to live:
        // the chrome now floats as a sibling of the board rather than inside it, so a
        // reservation that only the board could see would have let the session pill and
        // the command bar be the two things that DO sit underneath the dock.
        // Also read back by the phase ghost card, which is placed in flow coordinates.
        '--brain-dock-left': `${left}px`,
        '--brain-dock-right': `${right}px`,
      } as CSSProperties}
    >{children}</div></CanvasPhaseProvider>;
}
