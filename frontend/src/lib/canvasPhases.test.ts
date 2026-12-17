// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CANVAS_PHASES,
  canvasPhaseStorageKey,
  readChosenCanvasPhase,
  surfacesAddedByPhase,
  writeCanvasPhase,
} from './canvasPhases';
import { boardCanvasSurfaces } from './canvasSurfaces';

describe('surfacesAddedByPhase — the phone sheet’s "adds …" line', () => {
  it('names exactly what each phase offers that the one before did not', () => {
    expect(surfacesAddedByPhase('idea')).toEqual(['chat', 'graph', 'ideas', 'knowledge', 'room']);
    expect(surfacesAddedByPhase('make')).toEqual(['app']);
    expect(surfacesAddedByPhase('run')).toEqual(['operate']);
    expect(surfacesAddedByPhase('measure')).toEqual(['insights', 'sessions']);
    expect(surfacesAddedByPhase('reach')).toEqual(['launch']);
  });

  it('adds up, phase by phase, to what the last phase offers', () => {
    const added = CANVAS_PHASES.flatMap((phase) => surfacesAddedByPhase(phase));
    expect(new Set(added).size).toBe(added.length);
    // The last phase offers every board surface: none is registered but reachable from no phase.
    expect([...added].sort()).toEqual(boardCanvasSurfaces().map((def) => def.id).sort());
  });
});

describe('the phase is remembered per canvas (PRD 32 · W2)', () => {
  const LEGACY_KEY = 'builderforce:create:phase';
  beforeEach(() => { window.localStorage.clear(); });

  it('keys the choice on the session id', () => {
    expect(canvasPhaseStorageKey('abc')).toBe('builderforce:create:phase:abc');
    writeCanvasPhase('measure', 'abc');
    expect(window.localStorage.getItem('builderforce:create:phase:abc')).toBe('measure');
  });

  it('keeps two canvases’ phases apart', () => {
    writeCanvasPhase('measure', 'canvas-a');
    writeCanvasPhase('make', 'canvas-b');
    expect(readChosenCanvasPhase('canvas-a')).toBe('measure');
    expect(readChosenCanvasPhase('canvas-b')).toBe('make');
    expect(readChosenCanvasPhase('canvas-c')).toBeUndefined();
  });

  it('reads nothing when no choice was ever made — the canvas then opens at its frontier', () => {
    expect(readChosenCanvasPhase('fresh')).toBeUndefined();
  });

  it('ignores a value that is not a phase', () => {
    window.localStorage.setItem(canvasPhaseStorageKey('junk'), 'admin');
    expect(readChosenCanvasPhase('junk')).toBeUndefined();
  });

  it('ignores the legacy global key on read, and removes it on the first per-canvas write', () => {
    window.localStorage.setItem(LEGACY_KEY, 'reach');
    // Never migrated: one phase per BROWSER was never this canvas's truth.
    expect(readChosenCanvasPhase('canvas-a')).toBeUndefined();
    expect(window.localStorage.getItem(LEGACY_KEY)).toBe('reach');

    writeCanvasPhase('make', 'canvas-a');
    expect(window.localStorage.getItem(LEGACY_KEY)).toBeNull();
    expect(readChosenCanvasPhase('canvas-a')).toBe('make');
  });
});
