import { describe, expect, it, vi } from 'vitest';
import { recordSilentFailover } from './modelFallback';
import { getCell } from './runStore/runCells';

describe('regression: a silent failover is never skipped', () => {
  it('reports a move that names no conversation instead of dropping it', () => {
    const report = vi.fn();
    recordSilentFailover({ from: 'plan/m', reason: 'HTTP 503', notify: false }, report);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toContain('plan/m');
  });
  it('records a move that names its conversation on that run (no report)', () => {
    const report = vi.fn();
    recordSilentFailover({ from: 'plan/m', reason: 'HTTP 503', notify: false, conversationKey: 424242 }, report);
    expect(report).not.toHaveBeenCalled();
  });
  // regression: a string-keyed run (the canvas, `canvas:<sessionId>`) records the silent move on ITS trace, like a chat run.
  it('regression: a move on a string run key lands on that run\'s trace', () => {
    const report = vi.fn();
    const key = 'canvas:session-silent';
    const cell = getCell(key);
    recordSilentFailover({ from: 'plan/m', reason: 'HTTP 503', notify: false, conversationKey: key }, report);
    expect(report).not.toHaveBeenCalled();
    expect(cell.trace.some((step) => step.label === 'loop.model_failover')).toBe(true);
  });
});
