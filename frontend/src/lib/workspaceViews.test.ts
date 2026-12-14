import { describe, expect, it } from 'vitest';
import { composerNextSteps } from './composerNextSteps';
import { canvasSurfaceDefinition } from './canvasSurfaces';
import {
  DEFAULT_WORKSPACE_VIEW,
  WORKSPACE_VIEWS,
  isWorkspaceView,
  viewForStage,
  viewForSurface,
  workspaceViewDefinition,
} from './workspaceViews';

describe('workspace views — the one view bar as data', () => {
  it('includes World and the explicit Board view', () => {
    expect(WORKSPACE_VIEWS.map((def) => def.id)).toEqual(['room', 'board', 'preview', 'code', 'data', 'runs', 'insights']);
    expect(isWorkspaceView('runs')).toBe(true);
    expect(isWorkspaceView('nope')).toBe(false);
  });

  it('maps each view onto an existing surface, with the app reading for the three app views', () => {
    expect(workspaceViewDefinition('board').surface).toBe('graph');
    expect(workspaceViewDefinition('runs').surface).toBe('operate');
    expect(workspaceViewDefinition('insights').surface).toBe('insights');
    expect(['preview', 'code', 'data'].map((id) => {
      const def = workspaceViewDefinition(id as 'preview');
      return [def.surface, def.reading];
    })).toEqual([['app', 'preview'], ['app', 'code'], ['app', 'database']]);
    for (const def of WORKSPACE_VIEWS) expect(canvasSurfaceDefinition(def.surface).id).toBe(def.surface);
  });

  it('opens each arc stage on its default view', () => {
    expect(viewForStage('idea')).toBe('board');
    expect(viewForStage('make')).toBe('preview');
    expect(viewForStage('run')).toBe('runs');
    expect(viewForStage('measure')).toBe('insights');
    expect(viewForStage('reach')).toBe('board');
  });

  it('lights the tab for a surface and reading, and none for a surface that is not a view', () => {
    expect(viewForSurface('graph')).toBe('board');
    expect(viewForSurface('app', 'code')).toBe('code');
    expect(viewForSurface('app', 'database')).toBe('data');
    expect(viewForSurface('app')).toBe('preview');
    expect(viewForSurface('operate')).toBe('runs');
    expect(viewForSurface('ideas')).toBeNull();
    expect(viewForSurface('room')).toBe('room');
  });

  it('falls back to the board for an unknown view', () => {
    expect(workspaceViewDefinition('nope' as never).id).toBe(DEFAULT_WORKSPACE_VIEW);
  });

  it('extends composerNextSteps with the view’s own list, and keeps the surface list for Preview', () => {
    const graph = canvasSurfaceDefinition('graph');
    expect(composerNextSteps(graph, 'idea', 'board').map((step) => step.labelKey))
      .toEqual(['nextSteps.board.capture.label', 'nextSteps.board.interview.label', 'nextSteps.board.experiment.label']);
    const app = canvasSurfaceDefinition('app');
    expect(composerNextSteps(app, 'make', 'preview')[0]?.labelKey).toBe('nextSteps.app.polish.label');
    expect(composerNextSteps(app, 'make', 'code')[0]?.labelKey).toBe('nextSteps.code.explain.label');
    // No view given: unchanged behaviour.
    expect(composerNextSteps(graph, null)).toEqual([]);
  });
});
