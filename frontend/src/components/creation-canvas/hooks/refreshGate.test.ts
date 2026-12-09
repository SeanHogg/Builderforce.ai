import { describe, expect, it, vi } from 'vitest';
import { createRefreshGate, isScreenIdle } from './refreshGate';

function gateOver(initiallyIdle: boolean) {
  const state = { idle: initiallyIdle };
  const run = vi.fn(async (_notice: string) => undefined);
  const onError = vi.fn();
  const gate = createRefreshGate({ isIdle: () => state.idle, run, onError });
  return { state, run, onError, gate };
}

describe('the server refresh gate', () => {
  it('regression: a refresh announced while the session is busy does not replace the screen', async () => {
    const { run, gate } = gateOver(false);
    expect(await gate.request('updated')).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(gate.deferred()).toBe('updated');
  });

  it('regression: a deferred refresh eventually runs, once, when the tab goes idle', async () => {
    const { state, run, gate } = gateOver(false);
    await gate.request('updated live');
    expect(gate.flushIfIdle()).toBe(false);
    state.idle = true;
    expect(gate.flushIfIdle()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith('updated live');
    expect(gate.flushIfIdle()).toBe(false);
  });

  it('a request made while idle runs at once and clears an older deferral', async () => {
    const { state, run, gate } = gateOver(false);
    await gate.request('first');
    state.idle = true;
    expect(await gate.request('second')).toBe(true);
    expect(run).toHaveBeenCalledWith('second');
    expect(gate.deferred()).toBeNull();
  });

  it('reports a failed deferred refresh instead of swallowing it', async () => {
    const { state, run, onError, gate } = gateOver(false);
    const failure = new Error('read failed');
    run.mockRejectedValueOnce(failure);
    await gate.request('x');
    state.idle = true;
    gate.flushIfIdle();
    await Promise.resolve();
    await Promise.resolve();
    expect(onError).toHaveBeenCalledWith(failure);
  });
});

describe('isScreenIdle', () => {
  it('regression: a viewer receives collaborator updates - its screen is never "unsaved", only a running write counts', () => {
    expect(isScreenIdle({ busy: false, canEdit: false, screenIsSaved: () => false })).toBe(true);
    expect(isScreenIdle({ busy: true, canEdit: false, screenIsSaved: () => true })).toBe(false);
  });

  it('an editor is idle only with nothing running and the screen saved', () => {
    expect(isScreenIdle({ busy: false, canEdit: true, screenIsSaved: () => true })).toBe(true);
    expect(isScreenIdle({ busy: false, canEdit: true, screenIsSaved: () => false })).toBe(false);
    expect(isScreenIdle({ busy: true, canEdit: true, screenIsSaved: () => true })).toBe(false);
  });

  it('regression: held journal events do not block a refresh - the gate never consults them', async () => {
    // The gate's only inputs are `isIdle` and `run`: unsent or held events (conflicts, refusals, dependency holds) are not among them.
    const { run, gate } = gateOver(true);
    expect(await gate.request('collaborator edit')).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
