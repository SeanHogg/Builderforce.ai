/** The hiring vocabulary's fields and flags — see `frontend/src/lib/hiringObjects.ts` for what each means and how it renders. */
import type { HiringObjectKind } from '../objectKinds.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const HIRING_SPEC_FLAGS: Readonly<Record<HiringObjectKind, SpecKindFlags>> = {
  candidate: {
    headline: F.none, location: F.none, source: F.none, stage: F.none, yearsExperience: F.none, fitScore: F.none, skills: F.none, links: F.none,
    postingRef: F.bookkeeping, resumeRef: F.bookkeeping, lastTouchAt: F.bookkeeping,
    consentBasis: F.bookkeeping, consentAt: F.bookkeeping, retainUntil: F.bookkeeping,
    // Self-identified EEO data: it must exist so the data has a lawful home, and the model must neither write nor read it.
    selfIdentification: F.restrictedBookkeeping,
    notes: F.none, summary: COMMON.summary,
  },
  talentPool: {
    criteria: F.none, channels: F.none, poolSize: F.none, members: F.none, exclusions: F.none, refreshedAt: F.bookkeeping,
    sources: COMMON.sources, summary: COMMON.summary,
  },
  jobPosting: {
    postingId: F.bookkeeping, level: F.none, location: F.none, employmentType: F.none, headcount: F.none, compBand: F.none, hiringManager: F.none,
    targetStartDate: F.none, mustHaves: F.none, niceToHaves: F.none, responsibilities: F.none,
    distribution: F.bookkeeping, postingUrl: F.bookkeeping, applicantCount: F.bookkeeping, summary: COMMON.summary,
  },
  shortlist: {
    postingRef: F.bookkeeping, method: F.none, ranked: F.none, knockouts: F.none, reviewedCount: F.bookkeeping, summary: COMMON.summary,
  },
  interviewLoop: {
    stages: F.none, candidateRef: F.bookkeeping, panel: F.none, candidateTimezone: F.none, kit: F.none,
    bookingUrl: F.bookkeeping, bookingExpiresAt: F.bookkeeping, scheduledAt: F.bookkeeping, summary: COMMON.summary,
  },
  scorecard: {
    candidateRef: F.bookkeeping, interviewerRef: F.bookkeeping, stage: F.none, attributes: F.none, overall: F.none, recommendation: F.none,
    submittedAt: F.bookkeeping, summary: COMMON.summary,
  },
  offer: {
    candidateRef: F.bookkeeping, postingRef: F.bookkeeping, candidateEmail: F.none, baseSalary: F.none, bonus: F.none, equity: F.none, startDate: F.none,
    expiresAt: F.deadline, approvals: F.bookkeeping, terms: F.none,
    signatureState: F.bookkeeping, signedAt: F.bookkeeping, signatureRequestId: F.bookkeeping, summary: COMMON.summary,
  },
  placement: {
    candidateRef: F.bookkeeping, postingRef: F.bookkeeping, client: F.none,
    // The frontend's shared counterparty resolver computes this from `client`; it is read-only.
    clientAccount: F.computedDerived,
    startedAt: F.none, feeAmount: F.none, feeBasis: F.none, splits: F.bookkeeping, guaranteeDays: F.none, guaranteeEndsAt: F.bookkeeping,
    invoiceState: F.bookkeeping, summary: COMMON.summary,
  },
};
