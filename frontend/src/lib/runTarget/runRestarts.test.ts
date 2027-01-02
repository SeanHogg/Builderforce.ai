import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerRunRestart, restartableRunFor, restartRunForAgents, stopRestartableRun, type RestartableRun } from './runRestarts';

const withdrawals: Array<() => void> = [];
function register(projectId: string, siteId?: string, overrides: Partial<RestartableRun> = {}) {
  const run = { restart: vi.fn(async () => true), manifestFiles: async () => ({}), stop: vi.fn(async () => undefined), ...overrides };
  const withdraw = registerRunRestart(projectId, run, siteId);
  withdrawals.push(withdraw);
  return { run, withdraw };
}
afterEach(() => { withdrawals.splice(0).forEach((withdraw) => withdraw()); });

describe('the runs this tab can restart', () => {
  it('regression: a card restarts and stops its own run, never that of another card of the project', async () => {
    const a = register('7', 'a').run;
    const b = register('7', 'b').run;
    expect(await restartRunForAgents('7', 'a')).toBe('restarted');
    expect(await stopRestartableRun('7', 'a')).toBe(true);
    expect(a.restart).toHaveBeenCalledOnce();
    expect(a.stop).toHaveBeenCalledOnce();
    expect(b.restart).not.toHaveBeenCalled();
    expect(b.stop).not.toHaveBeenCalled();
    expect(await restartRunForAgents('7', 'c')).toBe('not-running');
    expect(await stopRestartableRun('7', 'c')).toBe(false);
  });

  it('regression: one card letting go leaves the other\'s run restartable', () => {
    const a = register('7', 'a');
    const b = register('7', 'b');
    a.withdraw();
    expect(restartableRunFor('7', 'a')).toBeUndefined();
    expect(restartableRunFor('7', 'b')).toBe(b.run);
  });

  it('without a card the project\'s latest run answers, also when a card registered again', () => {
    register('7', 'a');
    register('7', 'b');
    const again = register('7', 'a').run;
    expect(restartableRunFor('7')).toBe(again);
  });

  it('an earlier owner\'s withdrawal leaves the run that took its place', () => {
    const old = register('7');
    const next = register('7');
    old.withdraw();
    expect(restartableRunFor('7')).toBe(next.run);
  });

  it('a restart that does not come back is said to have failed', async () => {
    register('7', undefined, { restart: async () => false });
    expect(await restartRunForAgents('7')).toBe('failed');
  });
});
