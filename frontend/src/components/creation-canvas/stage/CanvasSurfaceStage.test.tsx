// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';

// Every runtime the stage places is replaced by a spy that records the props it was handed: this file is about what the stage
// hands each one, not about what each one draws.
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
  CanvasKnowledgeSurface: probe.make('knowledge'),
  CanvasWorldSurface: probe.make('knowledge'),
  CanvasModel3dSurface: probe.make('model3d'),
  CanvasSceneGeneratorPanel: probe.make('scene3d'),
  CanvasTimelineSurface: probe.make('timeline'),
  CanvasWorldView: probe.make('world'),
}));
vi.mock('../CanvasChatSurface', () => ({ CanvasChatSurface: () => null }));
vi.mock('../CanvasInsightsSurface', () => ({ CanvasInsightsSurface: () => null }));
vi.mock('../CanvasVisitorsSurface', () => ({ CanvasVisitorsSurface: () => null }));
vi.mock('../CanvasOperateSurface', () => ({ CanvasOperateSurface: () => null }));
vi.mock('../CanvasLaunchSurface', () => ({ CanvasLaunchSurface: () => null }));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../room/WorldRoomDesignTab', () => ({ WorldRoomDesignTab: () => null }));
vi.mock('../CanvasIdeasSurface', () => ({ CanvasIdeasSurface: () => null }));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasSurfaceStage } = await import('./CanvasSurfaceStage');

afterEach(cleanup);
beforeEach(() => { for (const key of Object.keys(probe.seen)) delete probe.seen[key]; });

const noop = () => undefined;
const surfaceNode = { id: 'obj-1', data: { kind: 'site', title: 'Yard' } };

function renderStage(surface: string, options: { editable?: boolean; node?: typeof surfaceNode | null } = {}) {
  const exitSurface = vi.fn();
  const updateNodeData = vi.fn();
  const revealObject = vi.fn();
  const setShareOpen = vi.fn();
  const openGamePanel = vi.fn();
  const node = options.node === undefined ? surfaceNode : options.node;
  render(
    <CanvasTestValues
      boardState={{ surface, exitSurface, setSurface: noop, setPromptPlacement: noop, surfaceDef: { brainIsSurface: false }, setShareOpen, setPrompt: noop, tSocial: (key: string) => key } as never}
      host={{ hostSurfaces: undefined }}
      sessionState={{ setDockPanel: noop }}
      runtime={{ surfaceNode: node, cardsEditable: options.editable ?? true, updateNodeData, evermindProjectId: null, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
      actions={{
        intake: { appendAtCenter: noop }, files: { revealObject }, publishing: { openGamePanel, openPublishPanel: noop, openReleasesPanel: noop },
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
  return { exitSurface, updateNodeData, revealObject, setShareOpen, openGamePanel };
}

describe('CanvasSurfaceStage object-scoped surfaces', () => {
  it('regression: the object-scoped surfaces (site, timeline, world, model3d) render from one helper with the shared data/onExit/onEdit', () => {
    for (const surface of ['site', 'timeline', 'world', 'model3d'] as const) {
      const { exitSurface, updateNodeData } = renderStage(surface);
      const props = probe.seen[surface]!;
      expect(props.data).toBe(surfaceNode.data);
      expect(props.onExit).toBe(exitSurface);
      (props.onEdit as (patch: object) => void)({ title: 'Edited' });
      expect(updateNodeData).toHaveBeenCalledWith('obj-1', { title: 'Edited' });
      cleanup();
    }
  });

  it('regression: the page, play, facilitate, form and calendar surfaces take the same shared props from the same helper, plus their own', () => {
    for (const surface of ['page', 'play', 'facilitate', 'form', 'calendar'] as const) {
      const { exitSurface } = renderStage(surface);
      const props = probe.seen[surface]!;
      expect(props.data).toBe(surfaceNode.data);
      expect(props.onExit).toBe(exitSurface);
      cleanup();
    }
    renderStage('facilitate');
    expect(probe.seen.facilitate!.objectId).toBe('obj-1');
    cleanup();
    renderStage('form');
    expect(probe.seen.form!.objectId).toBe('obj-1');
    cleanup();
    const { openGamePanel, setShareOpen } = renderStage('play');
    expect(probe.seen.play!.objectId).toBe('obj-1');
    (probe.seen.play!.onShip as () => void)();
    (probe.seen.play!.onInvite as () => void)();
    expect(openGamePanel).toHaveBeenCalledWith('obj-1');
    expect(setShareOpen).toHaveBeenCalledWith(true);
    cleanup();
    const { revealObject, updateNodeData } = renderStage('calendar');
    (probe.seen.calendar!.onOpenObject as (id: string) => void)('x');
    (probe.seen.calendar!.onEditObject as (id: string, patch: object) => void)('x', { title: 'y' });
    expect(revealObject).toHaveBeenCalledWith('x');
    expect(updateNodeData).toHaveBeenCalledWith('x', { title: 'y' });
  });

  it('regression: a read-only board is handed no write by any object-scoped surface', () => {
    for (const surface of ['site', 'page', 'facilitate', 'form', 'calendar'] as const) {
      renderStage(surface, { editable: false });
      expect(probe.seen[surface]!.onEdit).toBeUndefined();
      expect(probe.seen[surface]!.onEditObject).toBeUndefined();
      cleanup();
    }
  });

  it('regression: no object resolving renders no object-scoped surface', () => {
    for (const surface of ['site', 'page', 'play', 'facilitate', 'form', 'calendar'] as const) {
      renderStage(surface, { node: null });
      expect(probe.seen[surface]).toBeUndefined();
      cleanup();
    }
  });
});

describe('workspace World stage', () => {
  it.each(['room', 'app', 'knowledge'])('uses one World shell for %s', (surface) => {
    renderStage(surface);
    const props = probe.seen.knowledge;
    expect(props?.reading).toBe(surface === 'knowledge' ? 'knowledge' : 'room');
    // The App surface is the World's ONE object panel: an object view whose page frame is the stage's slot.
    expect((props?.objectView as { bodySlot?: unknown } | undefined)?.bodySlot).toBe(surface === 'app' ? noop : undefined);
    expect(props?.roomDesigner).toBeDefined();
    expect(props?.stage).toBeUndefined();
  });
});
