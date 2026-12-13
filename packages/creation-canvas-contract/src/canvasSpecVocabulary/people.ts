/** The people-operations vocabulary's fields and flags — see `frontend/src/lib/peopleObjects.ts` for what each means and how it renders. */
import type { PeopleObjectKind } from '../people.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const PEOPLE_SPEC_FLAGS: Readonly<Record<PeopleObjectKind, SpecKindFlags>> = {
  employee: {
    personRef: F.none, jobTitle: F.none, department: F.none, managerRef: F.none, employment: F.none, location: F.none, startedAt: F.none, endedAt: F.none,
    band: F.none, competencies: F.none, offerRef: COMMON.offerRef, summary: COMMON.summary, confidentiality: COMMON.confidentiality, evidence: COMMON.evidence,
  },
  orgChart: {
    scope: F.none, asOf: F.none, scenario: F.none, headcount: F.derived, layers: F.derived, averageSpan: F.derived, nodes: F.derived, findings: F.derived,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
  headcountPlan: {
    period: F.none, approvedTotal: F.none, actualTotal: F.derived, budgetTotal: F.none, currency: F.none, annualCost: F.derived, loadingRate: F.none,
    teams: F.none, roles: F.none, assumptions: F.none, risks: F.none, summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
  compBand: {
    roleFamily: F.none, level: F.none, minimum: F.none, midpoint: F.none, maximum: F.none, currency: F.none, geoDifferential: F.none, benchmarkSource: F.none,
    placement: F.derived, equityFindings: F.derived, summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
  policy: {
    policyType: F.none, jurisdictions: F.none, owner: F.none, version: F.none, effectiveAt: F.none, reviewAt: F.deadline, appliesTo: F.none, body: F.none,
    acknowledgementRate: F.derived, roster: F.derived, signatureState: F.bookkeeping, signatureRequestId: F.bookkeeping,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality, evidence: COMMON.evidence,
  },
  employeeLifecycle: {
    direction: F.none, personRef: F.none, anchorDate: F.none, completion: F.derived, steps: F.none, accessRevocation: F.none, blockers: F.none,
    offerRef: COMMON.offerRef, summary: COMMON.summary, confidentiality: COMMON.confidentiality, evidence: COMMON.evidence,
  },
  absencePlan: {
    period: F.none, team: F.none, minimumCover: F.none, coverageRisk: F.derived, absences: F.none, gaps: F.derived, accruedLiability: F.none,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
  performanceReview: {
    personRef: F.none, reviewType: F.none, period: F.none, reviewer: F.none, overallRating: F.derived, ratings: F.derived, achievements: F.none,
    developmentAreas: F.none, goals: F.none, calibrationNote: F.none, summary: COMMON.summary, confidentiality: COMMON.confidentiality, evidence: COMMON.evidence,
  },
  skillsMatrix: {
    scope: F.none, criticalGaps: F.derived, busFactor: F.derived, matrix: F.derived, gaps: F.derived, requiredCompetencies: F.none,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
  case: {
    caseType: F.none, reference: F.none, raisedAt: F.none, handler: F.none, stage: F.none, dueAt: F.none, timeline: F.none, outcome: F.derived,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality, evidence: COMMON.evidence,
  },
  obligation: {
    jurisdiction: F.none, authority: F.none, obligationType: F.none, triggeredBy: F.none, dueAt: F.deadline, cadence: F.none, owner: F.none, penalty: F.none,
    status: F.none, summary: COMMON.summary, evidence: COMMON.evidence,
  },
  form: {
    purpose: F.none, audience: F.none, anonymous: F.none, questions: F.none, opensAt: F.none, closesAt: F.none, recipients: F.none, confirmationMessage: F.none,
    shareUrl: F.derived, responseCount: F.derived, completionRate: F.derived, distribution: F.derived, responses: F.derived,
    summary: COMMON.summary, confidentiality: COMMON.confidentiality,
  },
};
