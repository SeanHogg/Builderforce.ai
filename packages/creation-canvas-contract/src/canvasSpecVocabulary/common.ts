/**
 * Fields several spec kinds share (the frontend spreads one constant of each into many kinds): their flags are declared once here,
 * and every kind table that lists one refers to this entry, so a shared field cannot be bookkeeping in one kind and authored in another.
 */
import { SPEC_FLAGS, type SpecFlagSet } from './types.js';

export const COMMON_SPEC_FIELDS = {
  /** Cited evidence: a claim about the world needs a source. */
  sources: SPEC_FLAGS.bookkeeping,
  summary: SPEC_FLAGS.none,
  /** People vocabulary: the object's confidentiality level, authored per object. */
  confidentiality: SPEC_FLAGS.bookkeeping,
  /** People vocabulary: what proves each claim on an HR record. */
  evidence: SPEC_FLAGS.bookkeeping,
  /** People vocabulary: the `offer` an employment record began from; readable, never writable. */
  offerRef: SPEC_FLAGS.derivedBookkeeping,
  /** Founder money kinds: the ISO-4217 code every amount on the object is in; authored. */
  currency: SPEC_FLAGS.none,
  /** Sell-motion engagement: projected from the activity log by the share-engagement read; never authored. */
  shareUrl: SPEC_FLAGS.derived,
  shareOpens: SPEC_FLAGS.derived,
  shareLastSeenAt: SPEC_FLAGS.derived,
  engagementHotspots: SPEC_FLAGS.derived,
} as const satisfies Record<string, SpecFlagSet>;

export type CommonSpecFieldName = keyof typeof COMMON_SPEC_FIELDS;
