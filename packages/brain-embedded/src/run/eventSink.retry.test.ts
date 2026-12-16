import { describe, expect, it } from 'vitest';
import type { RunEvent } from '@builderforce/agent-run';
import { makeCell } from '../runStore/runCell';
import { brainEventSink, traceStepFor } from './eventSink';

const retry = {
  kind: 'run.retry', step: 2, reason: 'truncated', attempt: 1, max: 3, finishReason: 'length', model: 'm/x',
} as unknown as RunEvent;

describe('eventSink run.retry', () => {
  it('regression: a run.retry event maps to a trace step labelled run.retry carrying its facts', () => {
    const step = traceStepFor(retry, '2026-01-01T00:00:00.000Z');
    expect(step).toMatchObject({
      category: 'message',
      label: 'run.retry',
      args: { step: 2 },
      result: { reason: 'truncated', attempt: 1, max: 3, finishReason: 'length', model: 'm/x' },
    });
  });

  it('regression: the sink records the run.retry step on the run cell trace', async () => {
    const c = makeCell();
    await brainEventSink(c).emit(retry);
    expect(c.trace.map((event) => event.label)).toContain('run.retry');
  });
});
