import { describe, expect, it } from 'vitest';
import { stopRun, watchRunStop } from './runControl';

describe('watchRunStop', () => {
  it('aborts on a Stop of the watched key, even with no run live', () => {
    const watch = watchRunStop('canvas:s1');
    expect(watch.signal.aborted).toBe(false);
    stopRun('canvas:s1');
    expect(watch.signal.aborted).toBe(true);
    watch.dispose();
  });

  it('ignores a Stop of another key', () => {
    const watch = watchRunStop('canvas:s2');
    stopRun('canvas:other');
    expect(watch.signal.aborted).toBe(false);
    watch.dispose();
  });

  it('regression: a disposed watch is not aborted by a later Stop', () => {
    const watch = watchRunStop('canvas:s3');
    watch.dispose();
    stopRun('canvas:s3');
    expect(watch.signal.aborted).toBe(false);
  });

  it('every watcher of one key sees the same Stop', () => {
    const a = watchRunStop('canvas:s4');
    const b = watchRunStop('canvas:s4');
    stopRun('canvas:s4');
    expect([a.signal.aborted, b.signal.aborted]).toEqual([true, true]);
    a.dispose();
    b.dispose();
  });
});
