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
  it('leads with the World', () => {
    expect(WORKSPACE_VIEWS.map((def) => def.id)).toEqual(['room', 'preview', 'code', 'data', 'runs', 'insights']);
    expect(isWorkspaceView('runs')).toBe(true);
    expect(isWorkspaceView('nope')).toBe(false);
  });

  it('maps each view onto an existing surface, with the app reading for the three app views', () => {
    expect(workspaceViewDefinition('room').surface).toBe('room');
    expect(workspaceViewDefinition('runs').surface).toBe('operate');
    expect(workspaceViewDefinition('insights').surface).toBe('insights');
    expect(['preview', 'code', 'data'].map((id) => {
      const def = workspaceViewDefinition(id as 'preview');
      return [def.surface, def.reading];
    })).toEqual([['app', 'preview'], ['app', 'code'], ['app', 'database']]);
    for (const def of WORKSPACE_VIEWS) expect(canvasSurfaceDefinition(def.surface).id).toBe(def.surface);
  });

  it('opens each arc stage on its default view', () => {
    expect(viewForStage('idea')).toBe('room');
    expect(viewForStage('make')).toBe('preview');
    expect(viewForStage('run')).toBe('runs');
    expect(viewForStage('measure')).toBe('insights');
    expect(viewForStage('reach')).toBe('room');
  });

  it('lights the tab for a surface and reading, and none for a surface that is not a view', () => {
    expect(viewForSurface('app', 'code')).toBe('code');
    expect(viewForSurface('app', 'database')).toBe('data');
    expect(viewForSurface('app')).toBe('preview');
    expect(viewForSurface('operate')).toBe('runs');
    expect(viewForSurface('ideas')).toBeNull();
    expect(viewForSurface('room')).toBe('room');
  });

  it('falls back to the World for an unknown view', () => {
    expect(DEFAULT_WORKSPACE_VIEW).toBe('room');
    expect(workspaceViewDefinition('nope' as never).id).toBe(DEFAULT_WORKSPACE_VIEW);
  });

  it('extends composerNextSteps with the view’s own list, and keeps the surface list for Preview', () => {
    const app = canvasSurfaceDefinition('app');
    expect(composerNextSteps(app, 'make', 'preview')[0]?.labelKey).toBe('nextSteps.app.polish.label');
    expect(composerNextSteps(app, 'make', 'code')[0]?.labelKey).toBe('nextSteps.code.explain.label');
    // The World has no list of its own, so its view adds nothing to the phase's starters.
    const room = canvasSurfaceDefinition('room');
    expect(composerNextSteps(room, 'idea', 'room')).toEqual(composerNextSteps(room, 'idea'));
    // No view given: unchanged behaviour.
    expect(composerNextSteps(room, null)).toEqual([]);
  });
});
