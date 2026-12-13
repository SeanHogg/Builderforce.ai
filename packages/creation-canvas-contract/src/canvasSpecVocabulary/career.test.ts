import { describe, expect, it } from 'vitest';
import { CAREER_OBJECT_KINDS } from '../career.js';
import { CAREER_SPEC_FLAGS } from './career.js';

describe('CAREER_SPEC_FLAGS', () => {
  it('declares a table for every career kind', () => {
    expect(Object.keys(CAREER_SPEC_FLAGS).sort()).toEqual([...CAREER_OBJECT_KINDS].sort());
  });

  it('regression: the runway\'s weeks and pressure are computed and its projection is stored evidence', () => {
    const runway = CAREER_SPEC_FLAGS.runway;
    expect(runway.weeksRemaining).toEqual({ computed: true });
    expect(runway.pressure).toEqual({ computed: true });
    expect(runway.projection).toEqual({ derived: true });
    expect(runway.savings).toEqual({});
    expect(runway.currency).toEqual({ bookkeeping: true });
  });

  it('regression: an application\'s follow-up is a deadline and its proposal ref is bookkeeping', () => {
    expect(CAREER_SPEC_FLAGS.jobApplication.followUpAt).toEqual({ deadline: true });
    expect(CAREER_SPEC_FLAGS.jobApplication.proposalRef).toEqual({ bookkeeping: true });
    expect(CAREER_SPEC_FLAGS.jobApplication.daysSinceResponse).toEqual({ computed: true });
    expect(CAREER_SPEC_FLAGS.job.closesAt).toEqual({ deadline: true });
    expect(CAREER_SPEC_FLAGS.job.sources).toEqual({ bookkeeping: true });
  });

  it('regression: a timecard cannot assert its own lifecycle', () => {
    const timecard = CAREER_SPEC_FLAGS.timecard;
    expect(timecard.state).toEqual({ derived: true });
    expect(timecard.approvedAt).toEqual({ derived: true });
    expect(timecard.rejectReason).toEqual({ derived: true });
    expect(timecard.dueAt).toEqual({ deadline: true });
    expect(timecard.billableHours).toEqual({ computed: true });
  });
});
