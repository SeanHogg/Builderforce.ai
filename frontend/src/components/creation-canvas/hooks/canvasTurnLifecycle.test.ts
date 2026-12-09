import { describe, expect, it } from 'vitest';
import type { CanvasTurnScope } from '@/lib/canvasTurnScope';
import { beginCanvasTurn, endCanvasTurn } from './canvasTurnLifecycle';

function refs() {
  return { inFlightRequestRef: { current: '' }, turnScopeRef: { current: null as CanvasTurnScope | null } };
}

/** The turn hook's shape: begin, then the work, then end in a `finally`. */
async function runTurn(r: ReturnType<typeof refs>, text: string, work: () => Promise<void>) {
  const scope = beginCanvasTurn(r, text);
  try { await work(); } finally { endCanvasTurn(r, scope); }
}

describe('canvas turn lifecycle', () => {
  it('publishes the request and a fresh scope while the turn runs, and nothing outside a turn', async () => {
    const r = refs();
    expect(r.turnScopeRef.current).toBeNull();
    await runTurn(r, 'create an agent workforce', async () => {
      expect(r.inFlightRequestRef.current).toBe('create an agent workforce');
      expect(r.turnScopeRef.current).not.toBeNull();
    });
    expect(r.turnScopeRef.current).toBeNull();
  });

  it('regression: a FAILED turn still clears the request and drops the scope with what its tools recorded', async () => {
    const r = refs();
    await expect(runTurn(r, 'create an agent workforce', async () => {
      r.turnScopeRef.current!.failedTools.set('canvas_add_agent_team', 'boom');
      r.turnScopeRef.current!.creations.set('sig', Promise.resolve({}));
      throw new Error('turn failed');
    })).rejects.toThrow('turn failed');
    expect(r.inFlightRequestRef.current).toBe('');
    expect(r.turnScopeRef.current).toBeNull();
  });

  it('regression: a queued turn sees its own text and scope, not the previous turn\'s', async () => {
    const r = refs();
    const seen: Array<{ text: string; failures: number }> = [];
    await runTurn(r, 'first request', async () => { r.turnScopeRef.current!.failedTools.set('canvas_add_agent_team', 'x'); });
    await runTurn(r, 'queued request', async () => { seen.push({ text: r.inFlightRequestRef.current, failures: r.turnScopeRef.current!.failedTools.size }); });
    expect(seen).toEqual([{ text: 'queued request', failures: 0 }]);
  });

  it('regression: a late end of an earlier turn cannot erase the turn that has since begun', () => {
    const r = refs();
    const first = beginCanvasTurn(r, 'first request');
    const second = beginCanvasTurn(r, 'queued request');
    endCanvasTurn(r, first);
    expect(r.inFlightRequestRef.current).toBe('queued request');
    expect(r.turnScopeRef.current).toBe(second);
    endCanvasTurn(r, second);
    expect(r.inFlightRequestRef.current).toBe('');
    expect(r.turnScopeRef.current).toBeNull();
  });
});
