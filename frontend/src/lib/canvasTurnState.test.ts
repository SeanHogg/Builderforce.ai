import { describe, expect, it } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasNotices } from '@/lib/canvasNotices';
import { newCanvasTurnState } from './canvasTurnState';

const notices = {} as CanvasNotices;
const action = (name: string): BrainAction => ({ name, description: name, parameters: {}, run: async () => ({}) }) as unknown as BrainAction;

describe('newCanvasTurnState', () => {
  it('opens with no facts recorded and the tools indexed by name', () => {
    const state = newCanvasTurnState({ prompt: 'hello', notices, actions: [action('canvas_add_object')], canvasSnapshot: '{}' });
    expect(state.byName.has('canvas_add_object')).toBe(true);
    expect(state).toMatchObject({ canvasChanged: false, authoringArmed: false, narrowSearches: 0, lastToolError: '', buildTurn: false, buildAuthored: false });
    expect(state.changedFiles.size).toBe(0);
  });

  it('regression: an invited specialist never counts as a canvas mutation request', () => {
    const lead = newCanvasTurnState({ prompt: 'create a roadmap board', notices, actions: [], canvasSnapshot: '{}' });
    const specialist = newCanvasTurnState({ prompt: 'create a roadmap board', notices, actions: [], canvasSnapshot: '{}', participant: { name: 'Ada' } });
    expect(lead.mutationRequested).toBe(true);
    expect(specialist.participant).toBe(true);
    expect(specialist.mutationRequested).toBe(false);
  });
});
