import { describe, expect, it } from 'vitest';
import { CANVAS_LENSES, canvasLensDefinition, canvasLensHome, canvasLensSessionPath, isCanvasLens, lensChromeForRoute, lensForRoute } from './canvasLens';
import { isStageRoute } from './workbenchPolicy';

describe('canvas lenses — the registry', () => {
  it('names each lens once', () => {
    const ids = CANVAS_LENSES.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['canvas', 'media']);
  });

  it('opens the canvas in the World: full chrome, nothing forced on entry', () => {
    expect(canvasLensDefinition('canvas')).toMatchObject({
      chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true },
      initialView: 'room', holdsSurface: false, appModality: null, phaseFloor: null, brainDock: null, promptPlacement: null,
      tours: true, entryObject: null,
    });
    expect(canvasLensHome(canvasLensDefinition('canvas'))).toBeNull();
  });

  it('regression: the Studio lens is gone — /studio folded into the canvas, so a stale "studio" id reads as the canvas', () => {
    expect(isCanvasLens('studio')).toBe(false);
    expect(canvasLensDefinition('studio' as never).id).toBe('canvas');
  });

  it('presents Media as the board with chrome kept, opening a video in the timeline', () => {
    expect(canvasLensDefinition('media')).toMatchObject({
      chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true },
      initialView: 'board', holdsSurface: false, appModality: null, phaseFloor: 'make',
      brainDock: null, promptPlacement: null,
      tours: true, entryObject: { kind: 'video', surface: 'timeline' },
    });
    expect(canvasLensHome(canvasLensDefinition('media'))).toBeNull();
  });

  it('degrades an unknown id to the canvas lens rather than throwing', () => {
    expect(canvasLensDefinition('nope' as never).id).toBe('canvas');
    expect(isCanvasLens('canvas')).toBe(true);
    expect(isCanvasLens('media')).toBe(true);
    expect(isCanvasLens('nope')).toBe(false);
    expect(isCanvasLens(undefined)).toBe(false);
  });
});

describe('lensForRoute — one answer for "is this a board" and "how is it presented"', () => {
  it('keeps the offline device shell in the canonical workspace shell', () => {
    expect(lensForRoute('/create/local')).toBe('canvas');
    expect(lensForRoute('/create/2f1c0b7e-0000-4000-8000-000000000000')).toBe('canvas');
  });

  it('regression: a retired /studio path is no board — middleware redirects it before any shell reads it', () => {
    expect(lensForRoute('/studio')).toBeNull();
    expect(lensForRoute('/studio/local-abc')).toBeNull();
    expect(lensForRoute('/studio/project/42')).toBeNull();
  });

  it('reads a Media session as the media lens, and the public library as no board', () => {
    expect(lensForRoute('/media/abc')).toBe('media');
    expect(lensForRoute('/media')).toBeNull();
    expect(lensForRoute('/media/a/b')).toBeNull();
    expect(lensChromeForRoute('/media/x')?.shellSidebar).toBe(true);
    expect(canvasLensSessionPath('media', 'x', { surface: 'app' })).toBe('/media/x?surface=app');
  });

  it('reads a canvas board as the canvas lens, and the library as no board', () => {
    expect(lensForRoute('/create/local-abc')).toBe('canvas');
    expect(lensForRoute('/create/2f1c0b7e')).toBe('canvas');
    expect(lensForRoute('/create')).toBeNull();
    expect(lensForRoute('/pricing')).toBeNull();
  });

  it('is what the stage policy asks, so a canvas session keeps the board mounted', () => {
    expect(isStageRoute('/create/local-abc')).toBe(true);
    expect(isStageRoute('/create/local')).toBe(true);
    expect(isStageRoute('/brainstorm')).toBe(true);
  });
});

describe('canvasLensSessionPath — the redirect that keeps the lens', () => {
  it('addresses the same session through either lens', () => {
    expect(canvasLensSessionPath('canvas', 'local-abc')).toBe('/create/local-abc');
    expect(canvasLensSessionPath('media', 'local-abc')).toBe('/media/local-abc');
  });

  it('carries the query it is given and drops the empty entries', () => {
    expect(canvasLensSessionPath('canvas', 'srv-1', { surface: 'app', prompt: null })).toBe('/create/srv-1?surface=app');
    expect(canvasLensSessionPath('canvas', 'srv-1', { surface: null })).toBe('/create/srv-1');
  });
});

describe('lensChromeForRoute — what the app shell draws around a board', () => {
  it('regression: the device shell shows the left menu, the bottom nav and the team footer like a canvas board', () => {
    expect(lensChromeForRoute('/create/local')).toMatchObject({ shellSidebar: true, shellMobileNav: true, shellTeamBar: true });
    expect(lensChromeForRoute('/create/local-abc')).toMatchObject({ shellSidebar: true, shellMobileNav: true, shellTeamBar: true });
    expect(lensChromeForRoute('/pricing')).toBeNull();
  });
});
