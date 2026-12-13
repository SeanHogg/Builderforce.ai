/** The academic vocabulary's fields and flags — see `frontend/src/lib/academicObjects.ts` for what each means and how it renders. */
import type { AcademicObjectKind } from '../academic.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

/** Computed at render time from the board by a frontend `derive` closure; never stored, never authorable. */

export const ACADEMIC_SPEC_FLAGS: Readonly<Record<AcademicObjectKind, SpecKindFlags>> = {
  // ══ TEACHING ══
  cohort: {
    courseCode: F.none, term: F.none, enrolledCount: F.none, deliveryMode: F.none, instructors: F.none, roster: F.none, meetingPattern: F.none,
    progress: F.computed,
    ltiIssuer: F.bookkeeping, ltiMembershipsUrl: F.bookkeeping, summary: COMMON.summary,
  },
  assignment: {
    brief: F.none, cohortRef: F.none, releaseAt: F.none, dueAt: F.deadline, weight: F.none, maxMarks: F.none, attemptsAllowed: F.none,
    assessmentMode: F.none, rubricRef: F.none, outcomes: F.none, latePolicy: F.none, deliverables: F.none,
    submissionCount: F.computed, markedCount: F.computed,
    ltiLineItemUrl: F.bookkeeping, sources: COMMON.sources,
  },
  rubric: { levels: F.none, criteria: F.none, totalMarks: F.none, moderationRule: F.none, outcomes: F.none, summary: COMMON.summary },
  submission: {
    learnerRef: F.none, learnerName: F.none, assignmentRef: F.none, submittedAt: F.none, attempt: F.none, artifacts: F.none, declaration: F.none,
    // Written by the canvas itself and by the marking action, never by a model patch: a mark or ledger a model can write is an unearned one.
    integrity: F.derived, placements: F.none, mark: F.derived, markBreakdown: F.derived, feedback: F.derived,
    lateBy: F.computed,
  },
  gradebook: {
    cohortRef: F.none, assignments: F.none, gradeBands: F.none,
    marks: F.computed, distribution: F.computed, mean: F.computed, median: F.computed, passRate: F.computed,
    moderation: F.derived, summary: COMMON.summary,
  },
  accommodation: {
    learnerRef: F.none, provisions: F.none, extraTimePercent: F.none, formats: F.none, approvedBy: F.none, expiresAt: F.none, evidenceHeld: F.none,
  },
  feedbackBank: { rubricRef: F.none, comments: F.none, tone: F.none, usageCount: F.derived },
  lecture: {
    cohortRef: F.none, sessionAt: F.none, durationMinutes: F.none, outcomes: F.none, outline: F.none, materials: F.none, recordingUrl: F.none, captionsUrl: F.none,
    attendanceCount: F.derived, attendanceRate: F.computed, summary: COMMON.summary,
  },
  officeHours: { location: F.none, bookingPolicy: F.none, slots: F.none, utilisation: F.computed },
  curriculumMap: {
    programme: F.none, accreditor: F.none, reviewCycle: F.none, outcomes: F.none, mapping: F.none,
    coverage: F.computed, gaps: F.computed, sources: COMMON.sources,
  },

  // ══ RESEARCH ══
  grantProposal: {
    funder: F.none, scheme: F.none, requestedAmount: F.none, durationMonths: F.none, deadlineAt: F.deadline, aims: F.none, workPackages: F.none,
    budget: F.none, coInvestigators: F.none, impact: F.none, sources: COMMON.sources,
  },
  ethicsApproval: {
    committee: F.none, referenceNumber: F.none, protocolRef: F.none, riskLevel: F.none, submittedAt: F.none, decisionAt: F.none, expiresAt: F.none,
    decision: F.none, conditions: F.none, participantsCovered: F.none,
  },
  preRegistration: {
    registry: F.none, registrationId: F.none, registeredAt: F.none, timepoint: F.none, hypotheses: F.none, design: F.none, sampleSizeRationale: F.none,
    analysisPlan: F.none, exclusionRules: F.none, sources: COMMON.sources,
  },
  protocol: {
    objective: F.none, version: F.none, approvedBy: F.none, design: F.none, materials: F.none, procedure: F.none, measures: F.none, blinding: F.none,
    randomization: F.none, safety: F.none, sources: COMMON.sources,
  },
  consentForm: {
    audience: F.none, language: F.none, readingLevel: F.none, version: F.none, purposeStatement: F.none, risks: F.none, benefits: F.none, dataUse: F.none,
    withdrawalTerms: F.none, contact: F.none, approvedBy: F.none,
  },
  participantPool: {
    targetN: F.none, recruitedN: F.none, consentedN: F.none, sourceDescription: F.none, inclusionCriteria: F.none, exclusionCriteria: F.none,
    recruitmentChannels: F.none, compensation: F.none, demographics: F.none, consentRate: F.computed,
  },
  dataManagementPlan: {
    funderPolicy: F.none, dataTypes: F.none, personalData: F.none, storage: F.none, retentionYears: F.none, repository: F.none, doi: F.none, licence: F.none,
    accessConditions: F.none, sharingRestrictions: F.none,
  },
  literatureReview: {
    question: F.none, databases: F.none, searchStrings: F.none, searchedAt: F.none, inclusionCriteria: F.none, screening: F.none, included: F.none,
    synthesis: F.none, gaps: F.none, sources: COMMON.sources,
  },
  hypothesis: {
    statement: F.none, variables: F.none, predictedDirection: F.none, falsifiableBy: F.none, priorEvidence: F.none, testResult: F.none, sources: COMMON.sources,
  },
  manuscript: {
    targetJournal: F.none, manuscriptType: F.none, abstract: F.none, keywords: F.none, authors: F.none, sections: F.none, citationStyle: F.none,
    wordCount: F.none, doi: F.none, preprintUrl: F.none, dataAvailability: F.none, sources: COMMON.sources,
  },
  peerReview: {
    manuscriptRef: F.none, venue: F.none, reviewerRole: F.none, dueAt: F.deadline, recommendation: F.none, summaryAssessment: F.none, majorPoints: F.none,
    minorPoints: F.none, competingInterests: F.none, confidentialToEditor: F.none,
  },

  // ══ SCHOLARLY PRIMITIVES ══
  citation: {
    citationType: F.none, authors: F.none, year: F.none, container: F.none, publisher: F.none, volume: F.none, issue: F.none, pages: F.none, doi: F.none,
    url: F.none, accessedAt: F.none, citationKey: F.none, citationStyle: F.none, formatted: F.derived,
  },
  bibliography: { citationStyle: F.none, sortOrder: F.none, entries: F.none, entryCount: F.computed, formatted: F.derived },
  equation: { tex: F.none, equationNumber: F.none, altText: F.none, variables: F.none, assumptions: F.none, derivation: F.none, sources: COMMON.sources },
};
