import { describe, expect, it, vi } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasNotices } from '@/lib/canvasNotices';
import { canvasNeedsConfirm, canvasRunTool, canvasToolSpecs } from './canvasToolPort';
import { newCanvasTurnState } from './canvasTurnState';

const notices = {} as CanvasNotices;
const act = (name: string, run: (args: unknown) => unknown = () => ({}), extra: Record<string, unknown> = {}): BrainAction =>
  ({ name, description: `${name} d`, parameters: { type: 'object' }, run: async (args: unknown) => run(args), ...extra }) as unknown as BrainAction;
const stateFor = (actions: BrainAction[], prompt = 'hello') => newCanvasTurnState({ prompt, notices, actions, canvasSnapshot: '{}' });

describe('canvasToolSpecs', () => {
  it('projects each action to a function spec', () => {
    expect(canvasToolSpecs([act('a')])).toEqual([{ type: 'function', function: { name: 'a', description: 'a d', parameters: { type: 'object' } } }]);
  });
});

describe('canvasRunTool', () => {
  it('regression: a tool that staged a change records canvasChanged on the turn', async () => {
    const state = stateFor([act('canvas_add_object', () => ({ proposed: true }))]);
    await canvasRunTool({ state, autoApprove: () => false })('canvas_add_object', {});
    expect(state.canvasChanged).toBe(true);
  });

  it('an unknown tool returns an error outcome and records it', async () => {
    const state = stateFor([]);
    const out = await canvasRunTool({ state, autoApprove: () => false })('nope', {}) as { error: string };
    expect(out.error).toContain('nope');
    expect(state.lastToolError).toContain('nope');
  });

  it('regression: once authoring is armed, research tools are withdrawn and never run', async () => {
    const run = vi.fn(() => ({}));
    const state = stateFor([act('canvas_read_snapshot', run)], 'create a roadmap board');
    state.authoringArmed = true;
    const out = await canvasRunTool({ state, autoApprove: () => false })('canvas_read_snapshot', {}) as { error: string };
    expect(run).not.toHaveBeenCalled();
    expect(out.error).toMatch(/research phase has ended/);
  });

  it('a throwing tool becomes an error outcome, and onToolDone is told', async () => {
    const onToolDone = vi.fn();
    const state = stateFor([act('t', () => { throw new Error('boom'); })]);
    await canvasRunTool({ state, autoApprove: () => false, onToolDone })('t', {});
    expect(onToolDone).toHaveBeenCalledWith(expect.objectContaining({ name: 't', isError: true }));
  });
});

describe('canvasNeedsConfirm', () => {
  const mutating = act('crm_update', () => ({}), { mutates: true });
  it('regression: the board\'s own canvas_* tools never ask', () => {
    const state = stateFor([act('canvas_add_object')]);
    expect(canvasNeedsConfirm({ state, autoApprove: () => false })({ name: 'canvas_add_object', args: {} })).toBe(false);
  });
  it('Auto mode skips the gate, read live', () => {
    let auto = false;
    const gate = canvasNeedsConfirm({ state: stateFor([mutating]), autoApprove: () => auto });
    auto = true;
    expect(gate({ name: 'crm_update', args: {} })).toBe(false);
  });
  it('an unknown tool does not ask', () => {
    expect(canvasNeedsConfirm({ state: stateFor([]), autoApprove: () => false })({ name: 'x', args: {} })).toBe(false);
  });
});
