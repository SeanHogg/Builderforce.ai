import { describe, expect, it } from 'vitest';
import { CANVAS_LENSES, canvasLensDefinition, canvasLensHome, canvasLensSessionPath, isCanvasLens, lensChromeForRoute, lensForRoute } from './canvasLens';
import { isStageRoute } from './workbenchPolicy';

describe('canvas lenses — the registry', () => {
  it('names each lens once', () => {
    const ids = CANVAS_LENSES.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['canvas', 'studio', 'media']);
  });

  it('keeps the canvas lens on the Board: full chrome, nothing forced on entry', () => {
    expect(canvasLensDefinition('canvas')).toMatchObject({
      chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true },
      initialView: 'board', holdsSurface: false, appModality: null, phaseFloor: null, brainDock: null, promptPlacement: null,
      tours: true, appSurfaceLink: 'studio', entryObject: null,
    });
    expect(canvasLensHome(canvasLensDefinition('canvas'))).toBeNull();
  });

  it('regression: Studio draws the SAME chrome as the canvas and differs only in its initial view', () => {
    expect(canvasLensDefinition('studio')).toMatchObject({
      chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true },
      initialView: 'preview', holdsSurface: false, appModality: 'designer', phaseFloor: 'make',
      brainDock: null, promptPlacement: null, tours: true, entryObject: null,
    });
    expect(canvasLensDefinition('studio').chrome).toEqual(canvasLensDefinition('canvas').chrome);
    // Nothing is HOME any more: both lenses draw the switchers, so nobody is stranded on one surface.
    expect(canvasLensHome(canvasLensDefinition('studio'))).toBeNull();
  });

  it('presents Media as the board with chrome kept, opening a video in the timeline', () => {
    expect(canvasLensDefinition('media')).toMatchObject({
      chrome: { topChrome: true, commandBar: true, shellSidebar: true, shellMobileNav: true, shellTeamBar: true },
      initialView: 'board', holdsSurface: false, appModality: null, phaseFloor: 'make',
      brainDock: null, promptPlacement: null,
      tours: true, appSurfaceLink: 'studio', entryObject: { kind: 'video', surface: 'timeline' },
    });
    expect(canvasLensHome(canvasLensDefinition('media'))).toBeNull();
  });

  it('degrades an unknown id to the canvas lens rather than throwing', () => {
    expect(canvasLensDefinition('nope' as never).id).toBe('canvas');
    expect(isCanvasLens('studio')).toBe(true);
    expect(isCanvasLens('media')).toBe(true);
    expect(isCanvasLens('nope')).toBe(false);
    expect(isCanvasLens(undefined)).toBe(false);
  });
});

describe('lensForRoute — one answer for "is this a board" and "how is it presented"', () => {
  it('reads a Studio session as the studio lens, guest and server ids alike', () => {
    expect(lensForRoute('/studio/local-abc')).toBe('studio');
    expect(lensForRoute('/studio/2f1c0b7e-0000-4000-8000-000000000000')).toBe('studio');
  });

  it('never reads the Studio home or the durable-project IDE as a board', () => {
    expect(lensForRoute('/studio')).toBeNull();
    expect(lensForRoute('/studio/local-abc/extra')).toBeNull();
    expect(lensForRoute('/studio/project/42')).toBeNull();
    expect(lensForRoute('/studio/project')).toBeNull();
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

  it('is what the stage policy asks, so a Studio session keeps the board mounted', () => {
    expect(isStageRoute('/studio/local-abc')).toBe(true);
    expect(isStageRoute('/create/local-abc')).toBe(true);
    expect(isStageRoute('/studio')).toBe(false);
    expect(isStageRoute('/studio/project/42')).toBe(false);
    expect(isStageRoute('/brainstorm')).toBe(true);
  });
});

describe('canvasLensSessionPath — the redirect that keeps the lens', () => {
  it('addresses the same session through either lens', () => {
    expect(canvasLensSessionPath('canvas', 'local-abc')).toBe('/create/local-abc');
    expect(canvasLensSessionPath('studio', 'local-abc')).toBe('/studio/local-abc');
  });

  it('carries the query it is given and drops the empty entries', () => {
    expect(canvasLensSessionPath('studio', 'srv-1', { surface: 'app', prompt: null })).toBe('/studio/srv-1?surface=app');
    expect(canvasLensSessionPath('canvas', 'srv-1', { surface: null })).toBe('/create/srv-1');
  });
});

describe('lensChromeForRoute — what the app shell draws around a board', () => {
  it('regression: a Studio session shows the left menu, the bottom nav and the team footer like a canvas board', () => {
    expect(lensChromeForRoute('/studio/local-abc')).toMatchObject({ shellSidebar: true, shellMobileNav: true, shellTeamBar: true });
    expect(lensChromeForRoute('/create/local-abc')).toMatchObject({ shellSidebar: true, shellMobileNav: true, shellTeamBar: true });
    expect(lensChromeForRoute('/pricing')).toBeNull();
  });
});
