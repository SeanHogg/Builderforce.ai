/** The marketing vocabulary's fields and flags — see `frontend/src/lib/marketingObjects.ts` for what each means and how it renders. */
import type { MarketingObjectKind } from '../marketing.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const MARKETING_SPEC_FLAGS: Readonly<Record<MarketingObjectKind, SpecKindFlags>> = {
  brandKit: {
    brandKitId: F.bookkeeping, palette: F.none, typography: F.none, logoUrl: F.none, logoDarkUrl: F.none, voice: F.none, doNotSay: F.none,
    // Counted from the board by a `derive` closure, never typed.
    boundObjects: F.computed,
    sources: COMMON.sources, summary: COMMON.summary,
  },
  audience: {
    audienceId: F.bookkeeping, rules: F.none, consentBasis: F.none, consentEvidence: F.none,
    // Written by the refresh, never typed.
    size: F.derived, suppressedCount: F.derived,
    sendableCount: F.computed, suppressedShare: F.computed,
    refreshedAt: F.derived,
    sources: COMMON.sources, summary: COMMON.summary,
  },
};
