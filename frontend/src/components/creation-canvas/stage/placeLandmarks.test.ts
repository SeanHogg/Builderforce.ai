import { describe, expect, it } from 'vitest';
import { CANVAS_SURFACES, boardCanvasSurfaces } from '@/lib/canvasSurfaces';
import { creationObjectSurface } from '../creationObjectSurfaces';
import type { CreationObjectKind } from '../types';
import { SURFACE_LANDMARKS, TOUR_LANDMARK } from '@builderforce/knowledge-graph-view';

describe('canvas place landmarks', () => {
  it('regression: every canvas surface, board and object alike, maps to a landmark', () => {
    for (const { id } of CANVAS_SURFACES) expect(SURFACE_LANDMARKS[id], id).toBeTruthy();
    expect(Object.keys(SURFACE_LANDMARKS).sort()).toEqual(CANVAS_SURFACES.map(({ id }) => id).sort());
  });

  it('regression: each board door stands as its design place instead of a flat box', () => {
    const doors = Object.fromEntries(boardCanvasSurfaces().map(({ id }) => [id, SURFACE_LANDMARKS[id]]));
    expect(doors).toMatchObject({
      chat: 'hq', graph: 'board', ideas: 'board', knowledge: 'knowledge', room: 'hq', app: 'app',
      operate: 'ops', insights: 'insights', sessions: 'insights', launch: 'launch',
    });
    expect(TOUR_LANDMARK).toBe('launch');
  });

  it('regression: a canvas object stands as its object (lot, plinth, portal, or a card lying flat)', () => {
    const of = (kind: string) => SURFACE_LANDMARKS[creationObjectSurface(kind as CreationObjectKind)!];
    expect(of('website')).toBe('site');
    expect(of('game')).toBe('game');
    expect(of('world')).toBe('world3d');
    expect(of('document')).toBe('card');
    expect(SURFACE_LANDMARKS.model3d).toBe('model');
    expect(SURFACE_LANDMARKS.scene3d).toBe('scene');
  });
});
