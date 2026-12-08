import { describe, expect, it, vi } from 'vitest';
import type { RunOutcome } from '@builderforce/agent-run';
import { settleThenPort, settledOf } from './afterSettle';

const finished = { kind: 'finished', output: 'done' } as unknown as RunOutcome;
const failed = { kind: 'failed' } as unknown as RunOutcome;
const paused = { kind: 'paused', question: 'which?' } as unknown as RunOutcome;

describe('settledOf', () => {
  it('a finished run carries its output', () => {
    expect(settledOf(finished, false)).toEqual({ kind: 'finished', answer: 'done', aborted: false });
  });
  it('a paused run carries its question', () => {
    expect(settledOf(paused, false)).toMatchObject({ kind: 'paused', answer: 'which?' });
  });
  it('a failed run that was aborted is stopped, not failed', () => {
    expect(settledOf(failed, true).kind).toBe('stopped');
    expect(settledOf(failed, false).kind).toBe('failed');
  });
  it('an error makes the run failed and is carried', () => {
    const error = new Error('x');
    expect(settledOf(finished, false, error)).toMatchObject({ kind: 'failed', error });
  });
});

describe('settleThenPort', () => {
  const runWith = (port?: unknown) => ({ req: { afterSettle: port }, c: { abort: undefined, trace: [] } }) as never;
  it('runs the settle first, then the port', async () => {
    const order: string[] = [];
    await settleThenPort(runWith(() => { order.push('port'); }), finished, async () => { order.push('settle'); });
    expect(order).toEqual(['settle', 'port']);
  });
  it('regression: a settle that throws still tells the port, and the throw propagates', async () => {
    const port = vi.fn();
    await expect(settleThenPort(runWith(port), finished, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(port).toHaveBeenCalledWith(expect.objectContaining({ kind: 'failed' }));
  });
  it('no port bound: only the settle runs', async () => {
    const settle = vi.fn(async () => {});
    await settleThenPort(runWith(undefined), finished, settle);
    expect(settle).toHaveBeenCalledOnce();
  });
});
