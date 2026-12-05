/**
 * The Daily AI Brief's subrequest budget - DATA, not code (docs/specs/zero-cost-platform.md).
 *
 * Cloudflare Free allows 50 subrequests per invocation, and every neon-http query, KV operation and `fetch` counts as
 * one. The brief runs inside whatever invocation a public read (or the operator's "Run now") happens to be, so
 * `runBriefStages` spends at most `BRIEF_SUBREQUEST_BUDGET` (35) of them: the remaining fifteen are headroom for the
 * read request itself (cache read, done-flag read) and for the lease claim, the lease release and the done-flag write.
 *
 * Each stage kind declares what it costs; the runner checks that the REMAINING budget covers the next stage's
 * estimate BEFORE starting it. The estimate counts the stage's real statements (the decision's own reads are counted
 * separately by the runner, as they happen):
 *
 *   collect  5 + one fetch per source (<= 4)  known-item lookup, item lookup, pair insert, candidate upsert, run upsert
 *   assess   6                                recent titles, item insert, own-source pairs, pair insert + re-score, delete
 *                                             (the pending read is the decision's)
 *   publish  5                                pool read, the WebSocket transaction (one connection), cache-version bump (<= 3)
 *   email    16 + TWO per recipient          issue read (4), previous cursor, run open/close-stale/resume (3), audience page,
 *                                             ONE batched preference read, cursor save, completion (2), plus 3 for a wrap
 *                                             mid-stage (an extra audience page, `prepareBatch` and a save); a send is one
 *                                             fetch and its failure record (`recordDeliveryFailure`) one more write
 *
 * Changing a stage's queries means changing its row here; a test pins that the table covers every stage kind.
 */

export const BRIEF_SUBREQUEST_BUDGET = 35;

/**
 * The most reads one decision makes (issue state, today's source runs, the pending candidates). The runner leaves
 * room for them before it decides, so the running total can never end above the budget.
 */
export const BRIEF_DECISION_READS_MAX = 3;

/**
 * Recipients one email stage mails. A send can cost TWO subrequests (the Resend fetch plus a `recordDeliveryFailure`
 * write when it fails), and the stage has a base of 16, so the biggest stage that still fits a FRESH invocation's
 * budget (2 decision reads + 16 + 2n <= 35) is 8 sends. A larger batch could never be started.
 */
export const BRIEF_EMAIL_SENDS_PER_BATCH = 8;
/** Sources one collect stage reads. */
export const BRIEF_COLLECT_SOURCES_PER_STAGE = 4;

export type BriefStageKind = 'collect' | 'assess' | 'publish' | 'email';

export interface BriefStageCost {
  /** Statements the stage always makes. */
  base: number;
  /** Extra subrequests per unit of work (a fetched source, a mailed recipient). */
  perUnit: number;
  /** The most units one stage takes. */
  maxUnits: number;
}

export const BRIEF_STAGE_COSTS: Readonly<Record<BriefStageKind, BriefStageCost>> = {
  collect: { base: 5, perUnit: 1, maxUnits: BRIEF_COLLECT_SOURCES_PER_STAGE },
  assess: { base: 6, perUnit: 0, maxUnits: 0 },
  publish: { base: 5, perUnit: 0, maxUnits: 0 },
  email: { base: 16, perUnit: 2, maxUnits: BRIEF_EMAIL_SENDS_PER_BATCH },
};

/** What a stage of this kind may cost at most: what the runner checks the remaining budget against. */
export const stageEstimate = (kind: BriefStageKind): number => {
  const cost = BRIEF_STAGE_COSTS[kind];
  return cost.base + cost.perUnit * cost.maxUnits;
};

/** What a stage that did `units` of work cost. */
export const stageCost = (kind: BriefStageKind, units: number): number => {
  const cost = BRIEF_STAGE_COSTS[kind];
  return cost.base + cost.perUnit * Math.min(Math.max(units, 0), cost.maxUnits);
};
