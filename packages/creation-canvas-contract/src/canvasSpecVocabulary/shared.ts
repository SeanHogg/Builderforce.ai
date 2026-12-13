/** The cross-domain ("shared") vocabulary's fields and flags — see `frontend/src/lib/sharedCanvasObjects.ts` for what each means and how it renders. */
import type { SharedObjectKind } from '../objectKinds.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

/** A field the frontend computes with a `derive` closure from the rest of the card; never stored, never authorable. */

export const SHARED_SPEC_FLAGS: Readonly<Record<SharedObjectKind, SpecKindFlags>> = {
  sequence: {
    direction: F.none, sequenceState: F.bookkeeping, audience: F.none, steps: F.none, stopOnReply: F.none,
    // The runner's cursor: a model editing it could re-send to somebody who already replied.
    enrolments: F.derived,
    enrolled: F.computed, replyRate: F.computed, sequenceProgress: F.computed,
    lastRunAt: F.derived, summary: COMMON.summary,
  },
  poll: {
    prompt: F.none, pollFormat: F.none, options: F.none, scaleMax: F.none, gridXLabel: F.none, gridYLabel: F.none, anonymous: F.none,
    showResultsLive: F.none, closesAt: F.none,
    joinUrl: F.derived, responseCount: F.derived, results: F.derived, answers: F.derived,
    correctRate: F.computed, summary: COMMON.summary,
  },
  funnel: {
    funnelDomain: F.none, stages: F.none, sourceBreakdown: F.none,
    totalEntered: F.bookkeeping, totalConverted: F.bookkeeping, overallConversion: F.bookkeeping, medianCycleDays: F.bookkeeping, dateRange: F.bookkeeping,
    bottleneck: F.none, fetchedAt: F.bookkeeping, summary: COMMON.summary,
  },
  book: {
    author: F.none, coverImageUrl: F.none, coverDpi: F.none, pages: F.none, figures: F.none, contents: F.none, samplePages: F.none,
    formats: F.none, trimSize: F.none,
    pageCount: F.computed, figureCount: F.computed, wordCount: F.computed, summary: COMMON.summary,
  },
  calendar: {
    source: F.none, defaultView: F.none, events: F.none, eventCount: F.computed, nextEvent: F.computed, summary: COMMON.summary,
  },
};
