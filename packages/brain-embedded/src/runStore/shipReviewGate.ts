/**
 * REVIEW GATE (OD-1) — one independent review round over a diff, gated with the PURE gates in
 * `@builderforce/agent-tools/run-guards`. Split out of `shipGates`; it depends only on the leaf modules
 * (`shipReviews`, `shipEvidence`), so `deterministicFinish` can run it without an import cycle.
 */

import {
  MAX_BLOCKING_REVIEW_ROUNDS,
  applyReviewRoundCap,
  reviewGate,
  type GateVerdict,
  type ReviewVerdict,
} from '@builderforce/agent-tools/run-guards';
import type { BrainRunContext } from './brainRunContext';
import { nowIso, pushTrace } from './runCells';
import { evidenceSummary } from './shipEvidence';
import { authorModelsOf, recordPassedReview, reviewPassedFor } from './shipReviews';

/** One recorded review-gate round — the {@link RunCell.shipReviewRounds} entry shape. */
export interface ReviewRound {
  repo: string;
  round: number;
  verdict: ReviewVerdict;
}

/** What a review sub-run decided: the ok/refusal gate verdict plus the deduped advisories. */
export interface ReviewGateResult {
  verdict: GateVerdict;
  /** True when THIS call ran a review sub-run (false when a standing approval was reused). */
  reviewed: boolean;
  /** The recorded (cap-applied) verdict of the sub-run — null when no sub-run ran. */
  review: ReviewVerdict | null;
  advisories: readonly string[];
}

/** The rounds recorded for one repo, oldest first. */
function roundsFor(run: BrainRunContext, repo: string): ReviewRound[] {
  return run.c.shipReviewRounds.filter((r) => r.repo === repo);
}

/**
 * The repo's next review round: 1 + EVERY round already recorded for it — approved and
 * changes_requested alike. Counting only changes_requested lets the counter stall (a
 * cap-demoted approval is not changes_requested) and regress, so the resolution-only cap
 * could be dodged; every recorded round advances the sequence.
 */
function nextRoundOf(run: BrainRunContext, repo: string): number {
  return roundsFor(run, repo).length + 1;
}

/** The cap's check list: the deduped UNION of ALL the repo's earlier rounds' blocking findings. */
function priorBlockingOf(repoRounds: readonly ReviewRound[]): string[] {
  return dedupeAcrossRounds(repoRounds, (r) => r.verdict.findings, (f) => f.toLowerCase().replace(/\s+/g, ' ').trim());
}

/** The advisories deduped across ALL of the repo's recorded rounds (oldest first). */
function advisoriesFor(repoRounds: readonly ReviewRound[]): string[] {
  return dedupeAcrossRounds(repoRounds, (r) => r.verdict.advisories ?? [], (a) => a);
}

/** The ONE dedupe loop: every round's items, oldest first, first spelling kept, an empty key dropped. */
export function dedupeAcrossRounds(
  rounds: readonly ReviewRound[],
  itemsOf: (round: ReviewRound) => readonly string[],
  keyOf: (item: string) => string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const round of rounds) {
    for (const item of itemsOf(round)) {
      const key = keyOf(item);
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
  }
  return out;
}

/**
 * Ask the reviewer port for one independent review round and gate it with the PURE gates:
 * the review runs with this repo's `round` number and the union of its earlier blocking
 * findings; the resolution-only {@link applyReviewRoundCap} demotes a finding that matches
 * no prior blocker from {@link MAX_BLOCKING_REVIEW_ROUNDS} on; then `reviewGate` refuses on
 * no review / an author model / `changes_requested` / a moved diff. The CAPPED verdict is
 * recorded EVERY round (per repo), approved verdicts also land on `shipReviews`, and every
 * round is traced `ship.review_round`.
 */
export async function runReviewGate(
  run: BrainRunContext,
  currentDiffHash: string,
  change: { repo: string; diff: string; tool: string } = { repo: '', diff: '', tool: 'git_push' },
): Promise<ReviewGateResult> {
  const none = (verdict: GateVerdict): ReviewGateResult => ({ verdict, reviewed: false, review: null, advisories: [] });
  const reviewer = run.req.reviewer;
  if (!reviewer) return none({ ok: true, unavailable: [] });
  // A review of THIS diff already stands (genuine, or the cap-passed one) — the same bytes need no second sub-run.
  if (reviewPassedFor(run, currentDiffHash)) return none({ ok: true, unavailable: [] });
  const authors = authorModelsOf(run);
  const evidence = evidenceSummary(run);
  const repoRounds = roundsFor(run, change.repo);
  const round = nextRoundOf(run, change.repo);
  const priorBlocking = priorBlockingOf(repoRounds);
  const res = await reviewer.review({ repo: change.repo, diff: change.diff, evidence, authorModels: authors, priorBlocking, round });
  if ('refused' in res) {
    return none({ ok: false, reason: `${change.tool} refused: ${res.refused}` });
  }
  const capped = applyReviewRoundCap(res, priorBlocking, round);
  const verdict = reviewGate(capped, authors, currentDiffHash);
  // A cap that DEMOTED the verdict approved findings the reviewer still raised: the push passes on
  // THIS call's verdict, and the verdict is stored MARKED `capped` — never matched by
  // `approvedReviewFor` (a `complete` review-record must not name a reviewer who still flagged the
  // diff), but read by the close-out so the passed push can be closed (`reviewPassedFor`).
  const capApproved = capped.verdict === 'approved' && res.verdict !== 'approved';
  run.c.shipReviewRounds.push({ repo: change.repo, round, verdict: capped });
  if (verdict.ok) recordPassedReview(run, capped, capApproved);
  pushTrace(run.c, {
    ts: nowIso(),
    category: 'message',
    label: 'ship.review_round',
    args: {
      repo: change.repo,
      round,
      reviewer: capped.reviewerModel,
      blocking: capped.findings.length,
      advisory: (capped.advisories ?? []).length,
      capped: round >= MAX_BLOCKING_REVIEW_ROUNDS && capped.verdict !== res.verdict,
    },
  });
  return { verdict, reviewed: true, review: capped, advisories: advisoriesFor(roundsFor(run, change.repo)) };
}
