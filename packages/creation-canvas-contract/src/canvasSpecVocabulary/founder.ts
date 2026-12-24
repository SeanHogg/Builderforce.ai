/**
 * The founder vocabulary's fields and flags — see `frontend/src/lib/founderObjects.ts` (and `founderMeasureSpecs.ts`) for what each
 * means and how it renders. The bookkeeping names the empty-shell rule excludes (`FOUNDER_BOOKKEEPING_FIELDS`) are the fields flagged
 * `bookkeeping` below: they are read from this table, never listed a second time.
 */
import type { FounderObjectKind } from '../objectKinds.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const FOUNDER_SPEC_FLAGS: Readonly<Record<FounderObjectKind, SpecKindFlags>> = {
  company: {
    legalName: F.none, sector: F.none, stage: F.none, headcount: F.none, arr: F.none, website: F.none, geography: F.none, offerings: F.none,
    differentiators: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  competitor: {
    website: F.none, headquarters: F.none, estimatedRevenue: F.none, employeeRange: F.none, positioning: F.none, locations: F.none,
    pricingModel: F.none, strengths: F.none, weaknesses: F.none, segmentsServed: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  customerSegment: {
    sizeEstimate: F.none, valueEstimate: F.none, fitScore: F.none, geography: F.none, pains: F.none, buyingTriggers: F.none, channels: F.none,
    currentProvider: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  gtmPlan: {
    motion: F.none, salesCycleDays: F.none, targetCac: F.none, targetLtv: F.none, segments: F.none, channels: F.none, offer: F.none,
    proofPoints: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  marketSize: {
    method: F.none, potentialCustomers: F.none, serviceableCustomers: F.none, reachableCustomers: F.none, arpa: F.none, achievableShare: F.none,
    topDownMarket: F.none, topDownShare: F.none,
    // TAM / SAM / SOM and the triangulation gap are computed by the contract's `computeMarketSize`; the card never stores them.
    tam: F.computedDerived, sam: F.computedDerived, som: F.computedDerived, triangulationGap: F.computedDerived,
    sizeCheck: F.computed,
    summary: COMMON.summary, sources: COMMON.sources,
  },
  exitScenario: {
    companyRef: F.bookkeeping, exitValue: F.none, debt: F.none, vesting: F.none, summary: COMMON.summary,
  },
  battlecard: {
    againstCompetitor: F.none, wedge: F.none, targetSegments: F.none, switchTriggers: F.none, talkTrack: F.none, objections: F.none,
    switchOffer: F.none, doNotSay: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  idea: {
    stage: F.bookkeeping, verdict: F.none, scratch: F.none, problem: F.none, segment: F.none, riskiestAssumptions: F.none, nextStep: F.none, testedBy: F.none,
    evidence: F.computed,
    promotedTo: F.none, capturedAt: F.bookkeeping, summary: COMMON.summary, sources: COMMON.sources,
  },
  customerInterview: {
    participant: F.none, segment: F.none, heldAt: F.none, questions: F.none, painsHeard: F.none, quotes: F.none, verdict: F.none,
    summary: COMMON.summary, sources: COMMON.sources,
  },
  experiment: {
    hypothesis: F.none, decisionRule: F.none, primaryMetric: F.none, sampleSize: F.none, result: F.none, abTestKey: F.bookkeeping, trafficAllocation: F.derived,
    variants: F.none, evidence: F.computed, significance: F.computed, verdict: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  decision: {
    question: F.none, chosen: F.none, decidedBy: F.none, decidedAt: F.none, reversibility: F.none, options: F.none, rationale: F.none,
    revisitWhen: F.none, sources: COMMON.sources,
  },
  risk: {
    description: F.none, likelihood: F.none, impact: F.none, owner: F.none, mitigation: F.none, reviewedAt: F.none, sources: COMMON.sources,
  },
  objective: {
    owner: F.none, period: F.none, progress: F.none, keyResults: F.none, rationale: F.none, sources: COMMON.sources,
  },
  liveMetric: {
    value: F.none, unit: F.none, target: F.none, trend: F.none, binding: F.none, series: F.bookkeeping, fetchedAt: F.bookkeeping,
    summary: COMMON.summary,
  },
  trigger: {
    watches: F.none, watchesField: F.none, comparator: F.none, threshold: F.none, state: F.bookkeeping, lastEvaluatedAt: F.bookkeeping,
    thenDo: F.none, summary: COMMON.summary,
  },
  pricing: {
    model: F.none, grossMargin: F.none, paybackMonths: F.none, tiers: F.none, unitEconomics: F.none, competitorPricing: F.none,
    summary: COMMON.summary, sources: COMMON.sources,
  },
  capTable: {
    // The one authored field: the join to the company this card is the cap table OF. Everything else is folded from the ledger.
    companyRef: F.bookkeeping,
    asOf: F.derived, holders: F.derived, issued: F.derived, fullyDiluted: F.derived, poolAuthorized: F.derived, poolUnallocated: F.derived,
    convertibles: F.derived, ownershipCheck: F.computed, summary: COMMON.summary,
  },
  equityGrant: {
    reference: F.bookkeeping, holder: F.none, shareClass: F.none, instrument: F.none, quantity: F.derived, vested: F.derived,
    vestingStartAt: F.none, vestingMonths: F.none, cliffMonths: F.none, vestingFrequency: F.none, acceleration: F.none,
    // The cliff is written by the sync and is the first ownership date a `trigger` can watch.
    cliffAt: F.derivedDeadline,
    daysToCliff: F.computed, unvested: F.computed, vestedPercent: F.computed,
    pricePerShare: F.none, fmvPerShare: F.none, summary: COMMON.summary,
  },
  convertible: {
    reference: F.bookkeeping, instrumentKind: F.none, holder: F.none, principal: F.none, valuationCap: F.none, discountPercent: F.none,
    postMoney: F.none, interestRate: F.none, maturesAt: F.deadline, convertsInto: F.derived, summary: COMMON.summary,
  },
  fundingRound: {
    roundType: F.none, instrument: F.bookkeeping, leadInvestor: F.bookkeeping, roundStatus: F.bookkeeping, targetAmount: F.none,
    committed: F.bookkeeping, valuation: F.none, closeTarget: F.deadline, useOfFunds: F.none, investors: F.derived, syncedAt: F.bookkeeping,
    summary: COMMON.summary,
  },
  investorUpdate: {
    period: F.none, highlights: F.none, lowlights: F.none, metrics: F.none, asks: F.none, recipients: F.none, summary: COMMON.summary,
  },
  dataRoom: {
    audience: F.none, dataRoomId: F.bookkeeping, readiness: F.derived, documents: F.derived, unstampable: F.derived, ndaRequired: F.derived,
    watermark: F.derived, expiresAt: F.derivedDeadline,
    recipientName: F.bookkeeping, recipientEmail: F.bookkeeping, ndaState: F.bookkeeping, ndaSignatureRequestId: F.bookkeeping,
    shares: F.derived, views: F.derived, summary: COMMON.summary,
  },
  budget: {
    period: F.none, currency: COMMON.currency, plannedTotal: F.none, actualTotal: F.bookkeeping, variance: F.none, lines: F.none,
    assumptions: F.none, summary: COMMON.summary,
  },
  forecast: {
    horizon: F.none, currency: COMMON.currency, basis: F.none, runwayMonths: F.none, drivers: F.none, scenarios: F.none, periods: F.none,
    summary: COMMON.summary,
  },
  invoice: {
    customer: F.none,
    // Board-reference fields the frontend computes (`counterpartyAccountField`, `boardRefField`): derived and computed.
    customerAccount: F.computedDerived,
    invoiceNumber: F.none, contractRef: F.none, obligationRef: F.none, contractObligation: F.computedDerived, customerEmail: F.none,
    currency: COMMON.currency, amount: F.none, issuedAt: F.none, dueAt: F.deadline, paidAmount: F.none, ageingDays: F.bookkeeping,
    lineItems: F.none, collection: F.bookkeeping, collectionMode: F.none, issuedBy: F.bookkeeping, paymentLink: F.bookkeeping,
    summary: COMMON.summary,
  },
  bill: {
    vendor: F.none, vendorAccount: F.computedDerived, reference: F.none, contractRef: F.none, obligationRef: F.none,
    contractObligation: F.computedDerived, currency: COMMON.currency, amount: F.none, dueAt: F.deadline, category: F.none,
    approvedBy: F.bookkeeping, recurring: F.none, risks: F.none, summary: COMMON.summary,
  },
  payRun: {
    source: F.none, externalRef: F.bookkeeping, currency: COMMON.currency, periodStart: F.none, periodEnd: F.none, paidAt: F.none,
    grossAmount: F.none, employerTaxes: F.none, totalCost: F.none, employeeCount: F.none, lines: F.none, syncedAt: F.bookkeeping,
    summary: COMMON.summary,
  },
  contract: {
    reference: F.none, counterparty: F.none, counterpartyAccount: F.computedDerived, contractType: F.none, effectiveAt: F.none,
    renewsAt: F.deadline, currency: COMMON.currency, valueAmount: F.none, obligations: F.none,
    // The earliest obligation still owed: computed from `obligations` by the shared engine, and the second clock a `trigger` can watch.
    nextObligationAt: { deadline: true, computed: true },
    obligationCoverage: F.computed,
    documentBody: F.none, templateKey: F.bookkeeping, risks: F.none, signatureState: F.bookkeeping, signatureRequestId: F.bookkeeping,
    signedAt: F.bookkeeping, summary: COMMON.summary,
  },
  account: {
    partyRef: F.none, relationship: F.none, legalName: F.none, owner: F.none, website: F.none, segment: F.none, since: F.none,
    alsoKnownAs: F.none, contacts: F.none, history: F.derived, summary: COMMON.summary, sources: COMMON.sources,
  },
};
