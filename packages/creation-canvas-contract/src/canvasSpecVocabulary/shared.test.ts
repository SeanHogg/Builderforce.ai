import { describe, expect, it } from 'vitest';
import { SHARED_SPEC_FLAGS } from './shared.js';

describe('shared spec flags', () => {
  it('regression: the sequence cursor is derived, its counters are computed, its state is bookkeeping', () => {
    const sequence = SHARED_SPEC_FLAGS.sequence;
    expect(sequence.enrolments).toEqual({ derived: true });
    expect(sequence.sequenceState).toEqual({ bookkeeping: true });
    for (const name of ['enrolled', 'replyRate', 'sequenceProgress']) expect(sequence[name]).toEqual({ computed: true });
  });

  it('regression: poll tallies are derived and the quiz correct rate is computed', () => {
    const poll = SHARED_SPEC_FLAGS.poll;
    for (const name of ['joinUrl', 'responseCount', 'results', 'answers']) expect(poll[name]).toEqual({ derived: true });
    expect(poll.correctRate).toEqual({ computed: true });
    expect(poll.anonymous).toEqual({});
  });

  it('regression: funnel measurements are bookkeeping while the bottleneck verdict stays authored', () => {
    const funnel = SHARED_SPEC_FLAGS.funnel;
    for (const name of ['totalEntered', 'totalConverted', 'overallConversion', 'medianCycleDays', 'dateRange', 'fetchedAt']) {
      expect(funnel[name]).toEqual({ bookkeeping: true });
    }
    expect(funnel.bottleneck).toEqual({});
  });

  it('regression: book and calendar counters are computed from their rows', () => {
    for (const name of ['pageCount', 'figureCount', 'wordCount']) expect(SHARED_SPEC_FLAGS.book[name]).toEqual({ computed: true });
    for (const name of ['eventCount', 'nextEvent']) expect(SHARED_SPEC_FLAGS.calendar[name]).toEqual({ computed: true });
  });
});
