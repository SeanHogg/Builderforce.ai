/** The trace contract keeps `stepAttempts` beside `steps`: a valid count is kept, a malformed one is dropped (absent, never 0). */
import { describe, expect, it } from 'vitest';
import { parseRunOutcomeTrace } from './runOutcomeTrace.js';

const span = { stage: 'finish', ms: 1, startedAt: 0, step: 0 };

describe('parseRunOutcomeTrace: stepAttempts', () => {
  it('keeps a valid step-attempt count beside the real steps', () => {
    expect(parseRunOutcomeTrace({ spans: [span], steps: 1, stepAttempts: 2, invocations: 2 }))
      .toEqual({ spans: [span], steps: 1, stepAttempts: 2, invocations: 2 });
  });

  it('drops a malformed step-attempt count', () => {
    for (const bad of [-1, 1.5, 'two', null]) {
      expect(parseRunOutcomeTrace({ spans: [span], steps: 1, stepAttempts: bad })).toEqual({ spans: [span], steps: 1 });
    }
  });
});
