import { describe, expect, it, vi } from 'vitest';
import { errorText, reportFailureAs } from './reportedFailure';

describe('errorText', () => {
  it('formats an Error as "Name: message"', () => {
    expect(errorText(new TypeError('bad'))).toBe('TypeError: bad');
  });

  it('stringifies anything else', () => {
    expect(errorText('boom')).toBe('boom');
    expect(errorText(42)).toBe('42');
  });
});

describe('reportFailureAs', () => {
  it('regression: reports exactly the shape the DOs spelled out inline (log line, run identifiers, error text)', () => {
    const report = vi.fn();
    const failure = new Error('db down');

    reportFailureAs(report, 'cleanup', '[cloud-runner] outcome scoring failed', { executionId: 7 })(failure);

    expect(report).toHaveBeenCalledWith(failure, {
      operation: 'cleanup',
      context: { logMessage: '[cloud-runner] outcome scoring failed', details: { executionId: 7, error: 'Error: db down' } },
    });
  });

  it('carries a warning level only when one is given', () => {
    const report = vi.fn();

    reportFailureAs(report, 'alarm', 'x', {}, 'warning')('nope');
    reportFailureAs(report, 'alarm', 'x', {})('nope');

    expect(report.mock.calls[0]![1]).toMatchObject({ level: 'warning' });
    expect(report.mock.calls[1]![1]).not.toHaveProperty('level');
  });
});
