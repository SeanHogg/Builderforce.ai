import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetBrainRunStore, stopBeforeStart, stopRun, watchRunStop } from './runControl';
import * as runStop from './runStop';

afterEach(() => {
  resetBrainRunStore();
  vi.restoreAllMocks();
});

describe('run stop controls', () => {
  it('regression: stop controls stay reachable through runControl (same functions as runStop)', () => {
    expect(stopRun).toBe(runStop.stopRun);
    expect(stopBeforeStart).toBe(runStop.stopBeforeStart);
    expect(watchRunStop).toBe(runStop.watchRunStop);
  });

  it('regression: a failed stopped-before-start save is reported, not swallowed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const row = await stopBeforeStart(9901, 9901, { sendMessages: async () => { throw new Error('disk full'); } });
    expect(row).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('disk full'));
  });

  it('a Stop aborts a watcher on that key, and a disposed watcher is not aborted', () => {
    const live = watchRunStop(9902);
    const gone = watchRunStop(9902);
    gone.dispose();
    stopRun(9902);
    expect(live.signal.aborted).toBe(true);
    expect(gone.signal.aborted).toBe(false);
  });
});
