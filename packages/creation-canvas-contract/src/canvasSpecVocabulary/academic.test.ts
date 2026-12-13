import { describe, expect, it } from 'vitest';
import { ACADEMIC_OBJECT_KINDS } from '../academic.js';
import { ACADEMIC_SPEC_FLAGS } from './academic.js';
import { COMMON_SPEC_FIELDS } from './common.js';

describe('ACADEMIC_SPEC_FLAGS', () => {
  it('regression: declares a table for every academic kind', () => {
    expect(Object.keys(ACADEMIC_SPEC_FLAGS).sort()).toEqual([...ACADEMIC_OBJECT_KINDS].sort());
  });

  it('regression: marks, ledgers and attendance are derived, so no model patch can assert one', () => {
    const submission = ACADEMIC_SPEC_FLAGS.submission;
    for (const name of ['integrity', 'mark', 'markBreakdown', 'feedback']) expect(submission[name]).toEqual({ derived: true });
    expect(submission.lateBy).toEqual({ computed: true });
    expect(submission.placements).toEqual({});
    expect(ACADEMIC_SPEC_FLAGS.gradebook.moderation).toEqual({ derived: true });
    expect(ACADEMIC_SPEC_FLAGS.lecture.attendanceCount).toEqual({ derived: true });
    expect(ACADEMIC_SPEC_FLAGS.lecture.attendanceRate).toEqual({ computed: true });
  });

  it('regression: deadlines and LTI bookkeeping carry their flags, and shared fields refer to the common table', () => {
    expect(ACADEMIC_SPEC_FLAGS.assignment.dueAt).toEqual({ deadline: true });
    expect(ACADEMIC_SPEC_FLAGS.grantProposal.deadlineAt).toEqual({ deadline: true });
    expect(ACADEMIC_SPEC_FLAGS.peerReview.dueAt).toEqual({ deadline: true });
    expect(ACADEMIC_SPEC_FLAGS.cohort.ltiIssuer).toEqual({ bookkeeping: true });
    expect(ACADEMIC_SPEC_FLAGS.assignment.sources).toBe(COMMON_SPEC_FIELDS.sources);
    expect(ACADEMIC_SPEC_FLAGS.cohort.summary).toBe(COMMON_SPEC_FIELDS.summary);
    expect(ACADEMIC_SPEC_FLAGS.citation.formatted).toEqual({ derived: true });
  });
});
