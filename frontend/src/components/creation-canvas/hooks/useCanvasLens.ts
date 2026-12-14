/** Apply lens-specific chrome and phase defaults to the open session. */
import { useEffect, useMemo, useRef } from 'react';
import { useEffectEvent } from '@/hooks/useEffectEvent';
import { canvasLensDefinition, canvasLensExit, canvasLensHome, canvasLensSessionPath, type CanvasLens, type CanvasLensDef } from '@/lib/canvasLens';
import { CANVAS_PHASES, type CanvasPhase } from '@/lib/canvasPhases';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { readBrainDockPreferences, type BrainDockPreferences } from '../brainDockPreferences';
import { useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** Only what the runtime builds beside it is carried; the lens, session, surface, phase and viewport are read from their slices. */
export interface UseCanvasLensDeps {
  /** The board as loaded is on screen (`useCanvasSession`) — the phase floor waits for it. */
  boardLoaded: boolean;
  updateBrainDock: (patch: Partial<BrainDockPreferences>, persist?: boolean) => void;
}

export interface CanvasLensState {
  def: CanvasLensDef;
  /** The URL this board is being read at — where a sign-up or an OAuth round trip returns to. */
  boardPath: string;
  /** Back to the lens's home surface, while the reader is somewhere else; null otherwise. */
  returnHome: (() => void) | null;
  /** The surface the lens keeps the reader on, or null (`canvasLensHome`). */
  home: CanvasSurfaceId | null;
  /** Leave the current surface the way the lens says (`canvasLensExit`) — for a surface that
   *  is drawn here rather than by `CanvasSurfaceStage` (the room). */
  leaveSurface: () => void;
}

/** True when `phase` comes before `floor` in the methodology's order. */
export function phaseBefore(phase: CanvasPhase, floor: CanvasPhase): boolean {
  return CANVAS_PHASES.indexOf(phase) < CANVAS_PHASES.indexOf(floor);
}

export function useCanvasLens({ boardLoaded, updateBrainDock }: UseCanvasLensDeps): CanvasLensState {
  const { lens, sessionId } = useCanvasSessionFacts();
  // `showSurface` shows a surface WITHOUT persisting it as the person's preferred one; `chooseSurface` is the person's own (persisted) move.
  const { surface, setSurfaceState: showSurface, setSurface: chooseSurface, phase, setPhase } = useCanvasSurfaceSlice();
  // A phone never has the dock forced open over its board (the canvas's own rule).
  const { phoneViewport } = useCanvasViewSlice();
  const def = canvasLensDefinition(lens);
  /** The dock is showing a LENS's presentation rather than the person's own. */
  const lensDockRef = useRef(false);
  const enterLens = useEffectEvent((entered: CanvasLensDef) => {
    if (entered.brainDock && !phoneViewport) {
      updateBrainDock({ mode: 'docked', side: entered.brainDock.side, open: true }, false);
      lensDockRef.current = true;
    } else if (!entered.brainDock && lensDockRef.current) {
      lensDockRef.current = false;
      const own = readBrainDockPreferences();
      // A phone never has the dock stand open over its board, stored preference or not.
      updateBrainDock({ mode: own.mode, side: own.side, open: own.open && !phoneViewport }, false);
    }
  });
  useEffect(() => {
    enterLens(canvasLensDefinition(lens));
  }, [lens]);

  // The phase floor, once the loaded board's own phase is known (see the file note).
  const liftPhase = useEffectEvent((entered: CanvasLensDef) => {
    if (entered.phaseFloor && phaseBefore(phase, entered.phaseFloor)) setPhase(entered.phaseFloor, { keepSurface: true });
  });
  useEffect(() => {
    if (boardLoaded) liftPhase(canvasLensDefinition(lens));
  }, [boardLoaded, lens]);

  const home = canvasLensHome(def);
  const away = home !== null && surface !== home;
  return useMemo(() => ({
    def,
    boardPath: canvasLensSessionPath(def.id, sessionId),
    returnHome: away && home ? () => showSurface(home) : null,
    home,
    leaveSurface: () => {
      const target = canvasLensExit(def, surface);
      if (target) chooseSurface(target);
    },
  }), [away, chooseSurface, def, home, sessionId, showSurface, surface]);
}
