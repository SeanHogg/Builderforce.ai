import { describe, expect, it } from 'vitest';
import { applyBrainMirror, settledBrainMirror } from './canvasBrainMirror';

const chat = (data: Record<string, unknown>) => ({ id: 'brain', data: { kind: 'chat', title: 'Brain', ...data } });
const card = (id: string, data: Record<string, unknown> = {}) => ({ id, data: { kind: 'sticky', title: id, ...data } });

describe('settledBrainMirror', () => {
  it('always drops the run state (the flags and the trace) and keeps the transcript and answer', () => {
    const board = { nodes: [chat({ brainRunning: false, brainRunStartedAt: 5, messages: [1], trace: [2], aiResponse: 'a' })] };
    const kept = settledBrainMirror(board).nodes[0]!.data as Record<string, unknown>;
    expect(kept).not.toHaveProperty('brainRunning');
    expect(kept).not.toHaveProperty('brainRunStartedAt');
    expect(kept).not.toHaveProperty('trace');
    expect(kept).toMatchObject({ messages: [1], aiResponse: 'a' });
  });

  it('regression: a change confined to the trace is no synced change at all', () => {
    const at = (trace: unknown[]) => settledBrainMirror({ nodes: [chat({ messages: ['m'], aiResponse: 'a', trace })] });
    expect(JSON.stringify(at([1]))).toBe(JSON.stringify(at([1, 2, 3])));
  });

  it('while a turn runs, holds the last settled transcript and answer', () => {
    const held = { nodes: [chat({ messages: ['old'], aiResponse: 'settled' })] };
    const running = { nodes: [chat({ brainRunning: true, brainRunStartedAt: 1, messages: ['old', 'new'], trace: ['t0', 't1'], aiResponse: 'live' })] };
    expect(settledBrainMirror(running, held).nodes[0]!.data).toEqual({ kind: 'chat', title: 'Brain', messages: ['old'], aiResponse: 'settled' });
  });

  it('while a turn runs with nothing settled yet, keeps none of the live values', () => {
    const running = { nodes: [chat({ brainRunning: true, messages: ['m'], trace: ['t'], aiResponse: 'live' })] };
    expect(settledBrainMirror(running).nodes[0]!.data).toEqual({ kind: 'chat', title: 'Brain' });
  });

  it('leaves other kinds alone, even ones with a `messages` field of their own', () => {
    const board = { nodes: [card('c', { messages: ['own'], brainRunning: true })] };
    expect(settledBrainMirror(board).nodes[0]).toBe(board.nodes[0]);
  });
});

describe('applyBrainMirror', () => {
  const mirror = { messages: ['m'], trace: [{ i: 1 }], brainRunning: true, brainRunStartedAt: 1, aiResponse: 'a' };

  it('regression: a re-render with unchanged values returns the SAME nodes, so nothing is diffed, journaled or synced', () => {
    const nodes = [card('c'), chat(mirror)];
    // A structurally equal copy of the mirror, as the next render builds it.
    const next = applyBrainMirror(nodes, () => JSON.parse(JSON.stringify(mirror)) as Record<string, unknown>);
    expect(next).toBe(nodes);
  });

  it('replaces only the chat node whose mirror changed, and leaves other nodes identical', () => {
    const nodes = [card('c'), chat(mirror)];
    const next = applyBrainMirror(nodes, () => ({ ...mirror, aiResponse: 'b' }));
    expect(next).not.toBe(nodes);
    expect(next[0]).toBe(nodes[0]);
    expect((next[1]!.data as Record<string, unknown>).aiResponse).toBe('b');
  });
});
