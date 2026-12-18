// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { ObjectViewModel } from '@builderforce/knowledge-graph-view';

// THERE IS ONLY THE WORLD. Every surface the stage places in it is handed to the World's ONE object panel as its body; the
// World and every runtime are spies that record what they were handed.
const probe = vi.hoisted(() => {
  const seen: Record<string, Record<string, unknown> | undefined> = {};
  return { seen, make: (name: string) => (props: Record<string, unknown>) => { seen[name] = props; return null; } };
});

vi.mock('../CanvasSurfaceRouter', () => ({
  CanvasSurfaceRouter: ({ surface, surfaces }: { surface: string; surfaces: Record<string, unknown> }) => <>{surfaces[surface] as ReactNode}</>,
}));
vi.mock('../CanvasSiteSurface', () => ({ CanvasSiteSurface: probe.make('site') }));
vi.mock('../CanvasPageSurface', () => ({ CanvasPageSurface: probe.make('page') }));
vi.mock('../CanvasPlaySurface', () => ({ CanvasPlaySurface: probe.make('play') }));
vi.mock('../CanvasFacilitateSurface', () => ({ CanvasFacilitateSurface: probe.make('facilitate') }));
vi.mock('../CanvasFormSurface', () => ({ CanvasFormSurface: probe.make('form') }));
vi.mock('../CanvasCalendarSurface', () => ({ CanvasCalendarSurface: probe.make('calendar') }));
vi.mock('../canvasLazyPanels', () => ({
  WorldRoomDesignTab: () => null,
  CanvasKnowledgeSurface: probe.make('knowledgeSurface'),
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

afterEach(cleanup);
beforeEach(() => { for (const key of Object.keys(probe.seen)) delete probe.seen[key]; });

const noop = () => undefined;
const siteNode = { id: 'obj-1', data: { kind: 'site', title: 'Campaign landing page' } };

function renderStage(surface: string, surfaceOrigin: string | null) {
  const exitSurface = vi.fn();
  const setSurface = vi.fn();
  render(
    <CanvasTestValues
      boardState={{ surface, surfaceOrigin, exitSurface, setSurface, setPromptPlacement: noop, surfaceDef: { brainIsSurface: false }, setShareOpen: noop, setPrompt: noop, tSocial: (key: string) => key } as never}
      host={{ hostSurfaces: undefined }}
      sessionState={{ setDockPanel: noop }}
      runtime={{ surfaceNode: siteNode, cardsEditable: true, updateNodeData: noop, evermindProjectId: null, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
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
  return { exitSurface, setSurface };
}

/** The object view the World was handed, and the element its body is. */
function opened(): { view: ObjectViewModel | undefined; body: ReactElement | null } {
  const view = probe.seen.world?.objectView as ObjectViewModel | undefined;
  return { view, body: isValidElement(view?.body) ? view!.body as ReactElement : null };
}

describe('regression: a surface object opens in the World\'s ONE object panel, over the still-visible world', () => {
  it.each(['chat', 'ideas', 'operate', 'insights', 'sessions', 'launch'])('regression: %s, opened from its place in the World, is the panel body, not a page', (surface) => {
    renderStage(surface, 'room');
    expect(probe.seen.world?.reading).toBe('room');
    const { view, body } = opened();
    expect(view?.chromeless).toBe(true);
    expect(view?.title).toBeTruthy();
    expect(body).not.toBeNull();
    // The panel's body is the surface the canvas assembled (not a second copy): it is the only one, and only in the panel.
    expect(probe.seen[surface]).toBeUndefined();
  });

  it('regression: a deep link (?surface=insights, no origin) opens the World with the Insights panel open', () => {
    renderStage('insights', null);
    expect(probe.seen.world?.reading).toBe('room');
    // The global next-intl mock hands back the key: the board surface is titled by its own name.
    expect(opened().view?.title).toBe('creationCanvas.surface.insights.label');
  });

  it('regression: the Site object the World opened is its panel, titled by the object, closing back to the world', () => {
    renderStage('site', 'room');
    const { view } = opened();
    expect(view?.title).toBe('Campaign landing page');
    expect(view?.chromeless).toBe(true);
    expect(view?.bodySlot).toBeUndefined();
    expect(typeof view?.onClose).toBe('function');
  });

  it('regression: the Board, and an object opened from it, open in the World\'s object panel (no flat board in its place)', () => {
    renderStage('graph', null);
    expect(probe.seen.world?.reading).toBe('room');
    // The Board's panel is a page frame the stage's ONE kept-mounted board is laid over, not a second board as its body.
    expect(typeof opened().view?.bodySlot).toBe('function');
    expect(opened().body).toBeNull();
    cleanup();
    // Clear every spy's record (as `beforeEach` does) so the second render is read on its own. A literal
    // `delete probe.seen.world` would narrow `probe.seen.world` to `undefined` for the reads below.
    for (const key of Object.keys(probe.seen)) delete probe.seen[key];
    renderStage('site', 'graph');
    expect(probe.seen.world?.reading).toBe('room');
    expect(opened().view?.title).toBe('Campaign landing page');
    expect(opened().body).not.toBeNull();
  });

  it('regression: the World with nothing open has no object panel', () => {
    renderStage('room', null);
    expect(probe.seen.world?.objectView).toBeUndefined();
  });
});
