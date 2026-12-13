/** The operations vocabulary's fields and flags — see `frontend/src/lib/operationsObjects.ts` for what each means and how it renders. */
import type { OperationsObjectKind } from '../operations.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const OPERATIONS_SPEC_FLAGS: Readonly<Record<OperationsObjectKind, SpecKindFlags>> = {
  serviceAsset: {
    assetTag: F.none, assetClass: F.none, discipline: F.bookkeeping, site: F.none, makeModel: F.none, serialNumber: F.none, installedAt: F.none,
    warrantyUntil: F.none, criticality: F.none, condition: F.none, meterReading: F.none, nextServiceDue: F.none,
    serviceHistory: F.bookkeeping, lifetimeCost: F.computed, summary: COMMON.summary,
  },
  workOrder: {
    orderType: F.none, discipline: F.bookkeeping, priority: F.none, customerRef: F.bookkeeping, assetRef: F.bookkeeping, agreementRef: F.bookkeeping,
    site: F.none, reportedFault: F.none, slaDueAt: F.none, assignedTo: F.none, tasks: F.none, partsUsed: F.none, labourHours: F.none, labourRate: F.none,
    costToServe: F.computed, billable: F.none, resolution: F.none, firstTimeFix: F.derived, completedAt: F.derived, summary: COMMON.summary,
  },
  visit: {
    workOrderRef: F.bookkeeping, engineer: F.none, scheduledStart: F.none, arrivalWindow: F.none, durationMinutes: F.none, travelMinutes: F.none,
    site: F.none, access: F.none, checkInAt: F.derived, checkOutAt: F.derived, onSiteMinutes: F.computed, outcome: F.none, onSiteNotes: F.none,
    evidence: COMMON.evidence, signedBy: F.derived, summary: COMMON.summary,
  },
  dispatchBoard: {
    day: F.none, discipline: F.bookkeeping, area: F.none, engineers: F.none, unassigned: F.none, utilisation: F.computed, atRisk: F.computed,
    constraints: F.none, summary: COMMON.summary,
  },
  serviceAgreement: {
    customerRef: F.bookkeeping, coverage: F.none, coveredAssets: F.none, cadence: F.none, responseHours: F.none, resolutionHours: F.none, price: F.none,
    billingCycle: F.none, startsAt: F.none, endsAt: F.none, noticeDays: F.none, entitlements: F.none, consumed: F.computed, renewalRisk: F.none,
    summary: COMMON.summary,
  },
  estimate: {
    customerRef: F.bookkeeping, workOrderRef: F.bookkeeping, scope: F.none, lines: F.none, exclusions: F.none, total: F.computed, validUntil: F.none,
    terms: F.none, winProbability: F.none, acceptedAt: F.derived, declineReason: F.none, sources: COMMON.sources, summary: COMMON.summary,
  },
  inspection: {
    inspectionType: F.none, assetRef: F.bookkeeping, standard: F.none, inspector: F.none, performedAt: F.none, lines: F.none, passRate: F.computed,
    outcome: F.none, remedialWork: F.none, certificateRef: F.bookkeeping, nextDueAt: F.none, summary: COMMON.summary,
  },
  certification: {
    holder: F.none, credentialType: F.none, issuer: F.none, reference: F.none, scope: F.none, issuedAt: F.none, expiresAt: F.none, validity: F.computed,
    verifiedAt: F.derived, evidence: COMMON.evidence, summary: COMMON.summary,
  },
  inventoryItem: {
    sku: F.none, location: F.none, onHand: F.none, onOrder: F.none, reorderPoint: F.none, leadTimeDays: F.none, unitCost: F.none,
    supplierRef: F.bookkeeping, stockCoverage: F.computed, stockValue: F.computed, summary: COMMON.summary,
  },
  supplier: {
    contact: F.none, supplies: F.none, leadTimeDays: F.none, minimumOrder: F.none, terms: F.none, onTimeRate: F.none, approvals: F.bookkeeping,
    riskNotes: F.none, summary: COMMON.summary,
  },
  purchaseOrder: {
    supplierRef: F.bookkeeping, orderNumber: F.none, raisedAt: F.none, promisedAt: F.none, lines: F.none, total: F.computed,
    approvedBy: F.derived, receivedAt: F.derived, summary: COMMON.summary,
  },
  shipment: {
    purchaseOrderRef: F.bookkeeping, carrier: F.none, trackingRef: F.none, dispatchedAt: F.none, promisedAt: F.none, deliveredAt: F.derived,
    daysLate: F.computed, destination: F.none, contents: F.none, proofOfDelivery: F.bookkeeping, summary: COMMON.summary,
  },
  incident: {
    incidentType: F.none, severity: F.none, occurredAt: F.none, site: F.none, assetRef: F.bookkeeping, workOrderRef: F.bookkeeping, account: F.none,
    immediateAction: F.none, rootCause: F.none, correctiveActions: F.none, openActions: F.computed, reportable: F.none, reportedAt: F.derived,
    summary: COMMON.summary,
  },
};
