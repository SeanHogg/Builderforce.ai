// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { isValidElement } from 'react';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';
import { CANVAS_SURFACES, canvasWorldOpening, canvasWorldReading } from '@/lib/canvasSurfaces';

// EVERY OBJECT IN THE WORLD OPENS: table-driven over the surface registry, each surface the World opens is either the World's
// own 3D reading (interactive in 3D) or a body in the World's ONE object panel — never nothing, never an empty panel. The World
// and every runtime are spies recording what they were handed.
const probe = vi.hoisted(() => {
  const seen: Record<string, Record<string, unknown> | undefined> = {};
  return { seen, make: (name: string) => (props: Record<string, unknown>) => { seen[name] = props; return null; } };
});

vi.mock('../CanvasSurfaceRouter', () => ({ CanvasSurfaceRouter: () => null }));
vi.mock('../CanvasSiteSurface', () => ({ CanvasSiteSurface: probe.make('site') }));
vi.mock('../CanvasPageSurface', () => ({ CanvasPageSurface: probe.make('page') }));
vi.mock('../CanvasPlaySurface', () => ({ CanvasPlaySurface: probe.make('play') }));
vi.mock('../CanvasFacilitateSurface', () => ({ CanvasFacilitateSurface: probe.make('facilitate') }));
vi.mock('../CanvasFormSurface', () => ({ CanvasFormSurface: probe.make('form') }));
vi.mock('../CanvasCalendarSurface', () => ({ CanvasCalendarSurface: probe.make('calendar') }));
vi.mock('../canvasLazyPanels', () => ({
  WorldRoomDesignTab: () => null,
  CanvasWorldSurface: probe.make('world'),
  CanvasModel3dSurface: probe.make('model3d'),
  CanvasSceneGeneratorPanel: probe.make('scene3d'),
  CanvasTimelineSurface: probe.make('timeline'),
  CanvasWorldView: probe.make('worldView'),
}));
vi.mock('../CanvasChatSurface', () => ({ CanvasChatSurface: probe.make('chat') }));
vi.mock('../CanvasInsightsSurface', () => ({ CanvasInsightsSurface: probe.make('insights') }));
vi.mock('../CanvasVisitorsSurface', () => ({ CanvasVisitorsSurface: probe.make('sessions') }));
vi.mock('../CanvasOperateSurface', () => ({ CanvasOperateSurface: probe.make('operate') }));
vi.mock('../CanvasLaunchSurface', () => ({ CanvasLaunchSurface: probe.make('launch') }));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../CanvasIdeasSurface', () => ({ CanvasIdeasSurface: probe.make('ideas') }));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasSurfaceStage } = await import('./CanvasSurfaceStage');
const { CREATION_OBJECT_REGISTRY } = await import('../creationObjectRegistry');
const { creationObjectSurface } = await import('../creationObjectSurfaces');

afterEach(cleanup);
beforeEach(() => { for (const key of Object.keys(probe.seen)) delete probe.seen[key]; });

const noop = () => undefined;

/** The stage with `surface` opened from the World's room, about an object of the kind that surface authors. */
function openFromWorld(surface: string) {
  const node = { id: 'obj-1', data: { kind: surface === 'scene3d' ? 'scene' : 'site', title: 'The object' } };
  render(
    <CanvasTestValues
      // `title` is the canvas's own name (never empty in the product: 'Untitled session' until renamed); the App panel is titled
      // by its app, else by the canvas, so a harness without one would model a canvas that cannot exist.
      boardState={{ surface, surfaceOrigin: 'room', title: 'The canvas', exitSurface: noop, setSurface: noop, setPromptPlacement: noop, surfaceDef: { brainIsSurface: false }, setShareOpen: noop, setPrompt: noop, tSocial: (key: string) => key } as never}
      host={{ hostSurfaces: undefined }}
      sessionState={{ setDockPanel: noop }}
      runtime={{ surfaceNode: node, cardsEditable: true, updateNodeData: noop, evermindProjectId: null, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
      actions={{
        intake: { appendAtCenter: noop }, files: { revealObject: noop }, publishing: { openGamePanel: noop, openPublishPanel: noop, openReleasesPanel: noop },
        resume: { tailorResumeFromNode: noop, detachResumeFromNode: noop, createResumeShare: noop, listResumeShares: noop, revokeResumeShare: noop },
        brain: { rosterMembers: [] },
        handlers: { prove: noop } as never,
      } as never}
      sites={{ publishSite: noop as never }}
      chat={{ composer: null, conversation: {}, promptInBrainPanel: false, effectivePromptPlacement: 'float' } as never}
    >
      <CanvasSurfaceStage objectSlot={noop} />
    </CanvasTestValues>,
  );
  return probe.seen.world as { reading?: string; objectView?: ObjectViewModel } | undefined;
}

describe('regression: every object the World places opens — in 3D or in the ONE object panel', () => {
  it.each(CANVAS_SURFACES.map((def) => [def.id, canvasWorldOpening(def.id)] as const))('regression: %s opens as %s', (surface, opening) => {
    const world = openFromWorld(surface);
    expect(world).toBeDefined();
    if (opening === 'reading') {
      // The World IS the surface, interactive in 3D: no panel over it.
      expect(world?.reading).toBe(surface);
      expect(world?.objectView).toBeUndefined();
      return;
    }
    // A panel with something in it: the surface as its body, or the page frame the kept-alive App or Board is laid over.
    const view = world?.objectView;
    expect(view).toBeDefined();
    expect(view?.title).toBeTruthy();
    expect(isValidElement(view?.body) || typeof view?.bodySlot === 'function').toBe(true);
  });

  it('regression: the App opens straight to the App itself — its page frame, no intermediate Open step', () => {
    const view = openFromWorld('app')?.objectView;
    expect(typeof view?.bodySlot).toBe('function');
    expect(view?.chromeless).toBeFalsy();
  });

  it('regression: the Board opens in the ONE object panel over the still-drawn World — its page frame, never a flat editor in its place', () => {
    expect(canvasWorldOpening('graph')).toBe('panel');
    const world = openFromWorld('graph');
    // The World is still the stage (its reading unchanged) and the Board is its panel...
    expect(world?.reading).toBe('room');
    const view = world?.objectView;
    expect(view?.title).toBeTruthy();
    // ...whose page frame the stage's ONE kept-mounted board is laid over (`BoardPanelFrame`): no second board as a body.
    expect(typeof view?.bodySlot).toBe('function');
    expect(view?.body ?? null).toBeNull();
  });

  it('regression: the Board reads in the World whoever opened it, and an object opened from the Board stays in the World', () => {
    expect(canvasWorldReading('graph', null)).toBe('room');
    expect(canvasWorldReading('graph', 'knowledge')).toBe('knowledge');
    expect(canvasWorldReading('site', 'graph')).toBe('room');
    expect(canvasWorldReading('page', null)).toBeNull();
  });

  it('regression: every object kind on the board opens — its authoring surface in the World, or its own card face in the panel', () => {
    for (const { kind } of CREATION_OBJECT_REGISTRY) {
      const surface = creationObjectSurface(kind);
      // No authoring surface ⇒ the card IS the object: `BoardAgentWorld` opens its face in the panel (`useBoardCardPanelView`).
      if (surface === null) continue;
      expect(['reading', 'panel'], kind).toContain(canvasWorldOpening(surface));
      expect(canvasWorldReading(surface, 'room'), kind).not.toBeNull();
    }
  });

  it('regression: the Room opened from the knowledge reading turns the World to the Room (it was left on knowledge, opening nothing)', () => {
    expect(canvasWorldReading('room', 'knowledge')).toBe('room');
    expect(canvasWorldReading('knowledge', 'room')).toBe('knowledge');
  });
});
