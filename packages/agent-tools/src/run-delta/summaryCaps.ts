/**
 * run-delta/summaryCaps.ts — how long a list a stored summary keeps: the surviving duplicate groups (`summarizeRunDelta`) and a
 * standards-ledger row's failing locations (`buildStandardsLedger`). The counts always stay whole; only the listed entries are
 * capped. A leaf, so the summary and the ledger share the ONE cap without importing each other.
 */

/** The most entries one stored summary list holds. */
export const MAX_SUMMARY_SURVIVORS = 20;
