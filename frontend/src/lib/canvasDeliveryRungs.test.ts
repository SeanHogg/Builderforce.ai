import { describe, expect, it } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasNotices } from '@/lib/canvasNotices';
import { BUILD_RUNG, EXECUTIVE_RUNG, MUTATION_RUNG, SHORTFALL_RUNG, canvasDeliveryRungs, documentShortfallAnswer } from './canvasDeliveryRungs';
import { newCanvasTurnState } from './canvasTurnState';

const notices = { buildNotAuthored: 'build not authored' } as unknown as CanvasNotices;
const action = (name: string): BrainAction => ({ name, description: name, parameters: {}, run: async () => ({}) }) as unknown as BrainAction;
const rungsOf = (state: ReturnType<typeof newCanvasTurnState>) => canvasDeliveryRungs(state).rungs({} as never);
const find = (rungs: ReturnType<typeof rungsOf>, id: string) => rungs.find((rung) => rung.id === id)!;

describe('canvasDeliveryRungs', () => {
  const base = { notices, actions: [action('canvas_add_object')], canvasSnapshot: '{}' };

  it('the mutation rung applies to an imperative request nothing changed, and not once the board changed', () => {
    const state = newCanvasTurnState({ ...base, prompt: 'create a roadmap board' });
    expect(find(rungsOf(state), MUTATION_RUNG).applies).toBe(true);
    state.canvasChanged = true;
    expect(find(rungsOf(state), MUTATION_RUNG).applies).toBe(false);
  });

  it('regression: arming the authoring phase happens on the first re-statement, not at the start', () => {
    const state = newCanvasTurnState({ ...base, prompt: 'create a roadmap board' });
    expect(state.authoringArmed).toBe(false);
    find(rungsOf(state), MUTATION_RUNG).onRestate?.({} as never);
    expect(state.authoringArmed).toBe(true);
  });

  it('regression: a specialist turn has no authoring rungs', () => {
    const state = newCanvasTurnState({ ...base, prompt: 'create a roadmap board', participant: { name: 'Ada' } });
    const rungs = rungsOf(state);
    expect(find(rungs, MUTATION_RUNG).applies).toBe(false);
    expect(find(rungs, BUILD_RUNG).applies).toBe(false);
  });

  it('the build rung applies when a workspace was provisioned and no file was written', () => {
    const state = newCanvasTurnState({ ...base, prompt: 'hi' });
    state.buildTurn = true;
    expect(find(rungsOf(state), BUILD_RUNG).applies).toBe(true);
    state.buildAuthored = true;
    expect(find(rungsOf(state), BUILD_RUNG).applies).toBe(false);
  });

  it('the executive rung is sticky so it is offered once per turn', () => {
    expect(canvasDeliveryRungs(newCanvasTurnState({ ...base, prompt: 'x' })).sticky).toContain(EXECUTIVE_RUNG);
  });

  it('the shortfall rung does not apply without a requested length', () => {
    const state = newCanvasTurnState({ ...base, prompt: 'hello' });
    expect(documentShortfallAnswer(state)).toBeNull();
    expect(find(rungsOf(state), SHORTFALL_RUNG).applies).toBe(false);
  });
});
