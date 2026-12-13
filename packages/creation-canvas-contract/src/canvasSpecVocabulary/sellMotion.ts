/** The sell-motion vocabulary's fields and flags — see `frontend/src/lib/sellMotionObjects.ts` for what each means and how it renders. */
import type { SellMotionObjectKind } from '../sellMotion.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

/** Rendered from the rest of the object by a frontend `derive` closure: never stored, never authorable. */

export const SELL_MOTION_SPEC_FLAGS: Readonly<Record<SellMotionObjectKind, SpecKindFlags>> = {
  quote: {
    presentation: F.bookkeeping, buyer: F.none, buyerContact: F.none, currency: F.bookkeeping, lines: F.none, termMonths: F.none,
    subtotalCents: F.computed, discountCents: F.computed, totalCents: F.computed, contractValueCents: F.computed,
    expiresAt: F.deadline,
    // Written only by the send and the buyer-facing accept flows: a model that could assert an acceptance could close a deal nobody agreed to.
    quoteState: F.derived, acceptedAt: F.derived, acceptedBy: F.derived,
    terms: F.none,
    shareUrl: COMMON.shareUrl, shareOpens: COMMON.shareOpens, shareLastSeenAt: COMMON.shareLastSeenAt, engagementHotspots: COMMON.engagementHotspots,
    summary: COMMON.summary,
  },
  call: {
    counterparty: F.none, heldAt: F.none, durationMinutes: F.none, recordingUrl: F.bookkeeping,
    // An LLM-authored transcript is a fabricated quotation attributed to a named human being.
    transcript: F.derived, talkRatioPercent: F.derived,
    objections: F.none, commitment: F.none, nextStep: F.deadline, sentiment: F.none,
    shareUrl: COMMON.shareUrl, shareOpens: COMMON.shareOpens, shareLastSeenAt: COMMON.shareLastSeenAt, engagementHotspots: COMMON.engagementHotspots,
    summary: COMMON.summary,
  },
  trial: {
    prospect: F.none, sourceSessionId: F.bookkeeping, workspaceId: F.derived, startsAt: F.derived, expiresAt: F.deadline,
    daysRemaining: F.computed, activationCriteria: F.none, activation: F.derived, activationPercent: F.computed, outcome: F.none,
    shareUrl: COMMON.shareUrl, shareOpens: COMMON.shareOpens, shareLastSeenAt: COMMON.shareLastSeenAt, engagementHotspots: COMMON.engagementHotspots,
    summary: COMMON.summary,
  },
  trustPacket: {
    buyer: F.none, frameworks: F.none, controls: F.derived, documents: F.bookkeeping, subprocessors: F.derived, questionnaire: F.none,
    readyPercent: F.computed, openGaps: F.computed, assembledAt: F.derived,
    shareUrl: COMMON.shareUrl, shareOpens: COMMON.shareOpens, shareLastSeenAt: COMMON.shareLastSeenAt, engagementHotspots: COMMON.engagementHotspots,
    summary: COMMON.summary,
  },
  mutualActionPlan: {
    buyer: F.none, targetGoLiveAt: F.deadline, milestones: F.none, completionPercent: F.computed, nextDue: F.computed, planRisk: F.computed,
    handoffSessionId: F.derived,
    shareUrl: COMMON.shareUrl, shareOpens: COMMON.shareOpens, shareLastSeenAt: COMMON.shareLastSeenAt, engagementHotspots: COMMON.engagementHotspots,
    summary: COMMON.summary,
  },
};
