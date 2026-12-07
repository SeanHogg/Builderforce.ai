import { describe, expect, it, vi } from 'vitest';
import { onceReporter } from './PwaUpdateBanner';

describe('onceReporter', () => {
  it('regression: a failing update check is reported once per page session, not on every tick', () => {
    const report = vi.fn();
    const reportOnce = onceReporter(report);
    const first = new Error('fetch failed');
    reportOnce(first);
    reportOnce(new Error('fetch failed'));
    reportOnce(new Error('fetch failed'));
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith(first);
  });

  it('keeps separate sessions independent', () => {
    const a = vi.fn();
    const b = vi.fn();
    onceReporter(a)('x');
    onceReporter(b)('y');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});
