/** The legal vocabulary's fields and flags — see `frontend/src/lib/legalObjects.ts` for what each means and how it renders. */
import type { LegalObjectKind } from '../objectKinds.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const LEGAL_SPEC_FLAGS: Readonly<Record<LegalObjectKind, SpecKindFlags>> = {
  // Every field describes a real uploaded file and the real events that happened to it, so all of it is bookkeeping.
  legalDocument: {
    category: F.bookkeeping, entityId: F.bookkeeping, matterId: F.bookkeeping, ipId: F.bookkeeping, documentId: F.bookkeeping,
    artifactId: F.bookkeeping, checksum: F.bookkeeping, mime: F.bookkeeping, byteSize: F.bookkeeping, documentStatus: F.bookkeeping,
    signatureRequestId: F.bookkeeping, signedAt: F.bookkeeping, activeShares: F.bookkeeping, summary: COMMON.summary,
  },
  legalEntity: {
    recordId: F.bookkeeping, legalName: F.bookkeeping, entityType: F.bookkeeping, jurisdiction: F.bookkeeping, registrationNumber: F.bookkeeping,
    formedAt: F.bookkeeping, registeredAgent: F.bookkeeping, registeredAddress: F.bookkeeping, renewsAt: F.bookkeepingDeadline,
    entityStatus: F.bookkeeping, parentEntity: F.bookkeeping, registrations: F.bookkeeping, notes: F.bookkeeping, summary: COMMON.summary,
  },
  ipAsset: {
    recordId: F.bookkeeping, ipKind: F.bookkeeping, jurisdiction: F.bookkeeping, classification: F.bookkeeping, registrationNumber: F.bookkeeping,
    filedAt: F.bookkeeping, grantedAt: F.bookkeeping, renewsAt: F.bookkeepingDeadline, ipStatus: F.bookkeeping,
    assignedFrom: F.bookkeeping, assignedAt: F.bookkeeping, owner: F.bookkeeping, entityName: F.bookkeeping,
    // Computed from `assignedFrom` and `assignedAt` on the card.
    assignment: F.computed,
    notes: F.bookkeeping, summary: COMMON.summary,
  },
  legalMatter: {
    recordId: F.bookkeeping, matterKind: F.bookkeeping, counterparty: F.bookkeeping,
    // The frontend's shared counterparty resolver computes this from `counterparty`; it is read-only.
    counterpartyAccount: F.computedDerived,
    counsel: F.bookkeeping, owner: F.bookkeeping, matterStatus: F.bookkeeping, exposure: F.bookkeeping, currency: F.bookkeeping,
    exposureAmount: F.bookkeeping, spendToDate: F.bookkeeping,
    // Arithmetic over `spendToDate` and `exposureAmount` on the card.
    spendAgainstExposure: F.computed,
    openedAt: F.bookkeeping, nextActionAt: F.bookkeepingDeadline, closedAt: F.bookkeeping, timeline: F.bookkeeping,
    entityName: F.bookkeeping, notes: F.bookkeeping, summary: COMMON.summary,
  },
};
