import { expect, it, vi } from 'vitest';
import { instrumentActivation } from '../../test-integration/perfActivationProbe';

it('regression: startup before suite discovery records the real entry and every asynchronous registration', async () => {
  const context = {};
  const publicApi = {};
  let finish!: () => void;
  const registered = new Promise<void>(resolve => { finish = resolve; });
  const activate = vi.fn(async (_context: unknown) => { await registered; return publicApi; });
  const deactivate = vi.fn(() => 123);
  const load = vi.fn(() => ({ activate, deactivate }));
  const probe = instrumentActivation(load);
  expect(load).not.toHaveBeenCalled();
  const started = probe.activate(context);
  expect(() => probe.measurements()).toThrow('did not finish');
  finish();
  expect(await started).toBe(publicApi);
  const evidence = probe.measurements();
  try {
    expect(load).toHaveBeenCalledTimes(1);
    expect(activate).toHaveBeenCalledWith(context);
    expect(evidence.activationMs).toBeGreaterThanOrEqual(0);
    expect(evidence.stepLag.rows.map(row => row.step)).toEqual(['activate']);
    expect(probe.deactivate()).toBe(123);
  } finally {
    evidence.heap.stop();
    evidence.lag.stop();
    evidence.stepLag.dispose();
  }
});

it('regression: failure in cold entry evaluation rejects activation without exposing a partial sample', async () => {
  const error = new Error('product entry failed');
  const probe = instrumentActivation(() => { throw error; });
  await expect(probe.activate({})).rejects.toBe(error);
  expect(() => probe.measurements()).toThrow('did not finish');
});
