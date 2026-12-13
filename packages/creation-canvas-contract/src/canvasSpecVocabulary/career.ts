/** The career vocabulary's fields and flags — see `frontend/src/lib/careerObjects.ts` for what each means and how it renders. */
import type { CareerObjectKind } from '../career.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

/** Rendered from the rest of the object by a frontend `derive` closure: never stored, never authorable. */

export const CAREER_SPEC_FLAGS: Readonly<Record<CareerObjectKind, SpecKindFlags>> = {
  job: {
    employer: F.none, location: F.none, compensation: F.none, postingUrl: F.none, postedAt: F.none, closesAt: F.deadline,
    requirements: F.none, matchScore: F.none, matchedSkills: F.none, missingSkills: F.none, verdict: F.none,
    sources: COMMON.sources, summary: COMMON.summary,
  },
  jobApplication: {
    jobRef: F.none,
    // The lifecycle lives on the `job_proposals` row this projects; the card never asserts it.
    proposalRef: F.bookkeeping,
    stage: F.none, submittedAt: F.none, lastResponseAt: F.none, followUpAt: F.deadline, channel: F.none, contact: F.none,
    resumeRef: F.none, coverLetterRef: F.none, offerTerms: F.none, daysSinceResponse: F.computed, summary: COMMON.summary,
  },
  applicationPipeline: {
    seeking: F.none, weeklyTarget: F.none, applications: F.none,
    total: F.computed, open: F.computed, responseRate: F.computed, interviewRate: F.computed, longestSilence: F.computed,
    bottleneck: F.none, summary: COMMON.summary,
  },
  coverLetter: {
    jobRef: F.none, addressedTo: F.none, hook: F.none, body: F.none, evidence: F.none, referees: F.none,
    wordCount: F.computed, summary: COMMON.summary,
  },
  interviewPrep: {
    jobRef: F.none, interviewType: F.none, scheduledAt: F.deadline, panel: F.none, questions: F.none, riskAreas: F.none,
    questionsToAsk: F.none, stories: F.none, rehearsed: F.computed, summary: COMMON.summary,
  },
  runway: {
    currency: F.bookkeeping, savings: F.none, monthlyExpenses: F.none, monthlyIncome: F.none, expectedInflows: F.none, expectedOutflows: F.none,
    projection: F.derived, netMonthlyBurn: F.computed, weeksRemaining: F.computed, pressure: F.computed, assumptions: F.none, summary: COMMON.summary,
  },
  timecard: {
    // The lifecycle lives on the `timecards` row this projects; a card that could set its own status would approve its own invoice.
    timecardRef: F.bookkeeping,
    engagement: F.none, periodStart: F.none, periodEnd: F.none, state: F.derived, entries: F.none, rate: F.none, currency: F.bookkeeping,
    submittedAt: F.derived, approvedAt: F.derived, dueAt: F.deadline, rejectReason: F.derived,
    totalHours: F.computed, billableHours: F.computed, billableShare: F.computed, summary: COMMON.summary,
  },
};
