import { describe, expect, it } from 'vitest';
import { traceStepFor } from './eventSink';

describe('traceStepFor: a tool-extension hook that failed', () => {
  it('regression: run.extension_hook_failed is a trace step naming the hook, the step and the reason (never dropped)', () => {
    const step = traceStepFor({ kind: 'run.extension_hook_failed', step: 3, hook: 'requested', reason: 'claim failed' }, '2026-01-01T00:00:00.000Z');
    expect(step).toMatchObject({
      category: 'message',
      label: 'run.extension_hook_failed',
      args: { step: 3, hook: 'requested' },
    });
    expect(step?.result).toContain('requested');
    expect(step?.result).toContain('claim failed');
  });

  it('names each of the three hooks', () => {
    for (const hook of ['requested', 'dispatching', 'settled'] as const) {
      expect(traceStepFor({ kind: 'run.extension_hook_failed', step: 1, hook, reason: 'x' }, 't')?.args).toMatchObject({ hook });
    }
  });
});
