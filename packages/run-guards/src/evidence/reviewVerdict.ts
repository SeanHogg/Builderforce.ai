/**
 * The independent review's verdict (PRD 45 OD-1) and the resolution-only round cap that
 * enforces it in code. Pure. `reviewGate` (in `gates.ts`) reads the verdict this file defines.
 */

import { repeatedStandardFails, type ReviewStandardVerdict } from "./reviewStandards.js";

/**
 * How many review rounds may raise NEW blocking findings. From this round on the review is
 * resolution-only: a finding that does not match a prior blocking finding cannot block
 * (it becomes an advisory). 1-based — round 3 is the first capped round.
 */
export const MAX_BLOCKING_REVIEW_ROUNDS = 3;

/** OD-1: an independent review verdict, produced by a different model over the diff. */
export interface ReviewVerdict {
  reviewerModel: string;
  verdict: "approved" | "changes_requested";
  diffHash: string;
  /**
   * BLOCKING findings only: a defect that would ship broken behaviour, data loss, a security
   * hole, a failing build or test, or a stated requirement left unmet. An advisory never
   * belongs here — an advisory-only review is a pass.
   */
  findings: readonly string[];
  /** Style, speculative, hardening and documentation notes. Never a reason to refuse. */
  advisories?: readonly string[];
  /**
   * 1-based indices into the prior blocking list the reviewer was shown, naming which of
   * those findings are STILL unresolved. Present (even empty) means the reviewer answered
   * the resolution question; absent means it did not, and the cap falls back to text match.
   */
  unresolvedPrior?: readonly number[];
  /**
   * The reviewer's per-standard rubric answers (`docs/specs/engineering-standards.md` §2.3). A `fail` is ALSO
   * folded into `findings`, so `reviewGate` holds the run with no new gate. Absent on an old reviewer.
   */
  standards?: readonly ReviewStandardVerdict[];
}

/** A finding reduced to the words that decide whether two rounds raised the same defect. */
function findingKey(finding: string): string {
  return finding.toLowerCase().replace(/\s+/g, " ").trim();
}

/** `file:line` when the finding names one (`src/a.ts:12`), else null. The only location token two wordings of one defect share. */
function findingLocation(finding: string): string | null {
  const m = /([\w./\\-]+\.\w+):(\d+)/.exec(finding);
  return m ? `${m[1]!.replace(/\\/g, "/").toLowerCase()}:${m[2]}` : null;
}

/**
 * Did this round raise the SAME defect as an earlier one? Equality or containment of the
 * normalised text, or the same `file:line`. One function — the cap and the loop diagnostic
 * both read it, so neither grows a second similarity.
 */
export function findingMatchesPrior(finding: string, prior: readonly string[]): boolean {
  const key = findingKey(finding);
  if (!key) return false;
  const loc = findingLocation(finding);
  return prior.some((p) => {
    const pk = findingKey(p);
    if (!pk) return false;
    if (key === pk) return true;
    // Containment only when the shorter wording is long enough to be the same defect.
    // A short shared word ("error", "the") must not collapse two different findings.
    const shorter = Math.min(key.length, pk.length);
    if (shorter >= 24 && (key.includes(pk) || pk.includes(key))) return true;
    const pl = findingLocation(p);
    return loc !== null && pl === loc;
  });
}

/** Prior findings named by 1-based `unresolvedPrior`, dropping out-of-range and duplicates. */
function priorsNamed(indices: readonly number[] | undefined, priorBlocking: readonly string[]): string[] {
  if (!indices) return [];
  const still: string[] = [];
  const seen = new Set<number>();
  for (const i of indices) {
    if (!Number.isInteger(i) || i < 1 || i > priorBlocking.length || seen.has(i)) continue;
    seen.add(i);
    const prior = priorBlocking[i - 1];
    if (prior) still.push(prior);
  }
  return still;
}

/**
 * The resolution-only cap, applied in CODE (the prompt asks for it; this is what enforces it).
 * Before round {@link MAX_BLOCKING_REVIEW_ROUNDS} the verdict is unchanged. From that round on,
 * a blocking finding that does not match a prior blocking finding moves to `advisories`; when
 * none remain, the verdict is `approved`. A prior blocker that is still unresolved stays blocking.
 */
export function applyReviewRoundCap(
  verdict: ReviewVerdict,
  priorBlocking: readonly string[],
  round: number,
): ReviewVerdict {
  if (round < MAX_BLOCKING_REVIEW_ROUNDS || verdict.findings.length === 0) return verdict;
  // A present unresolvedPrior is the reviewer's answer: only those prior findings still block.
  // Anything else this round raised — including a new wording of a named prior — is advisory.
  // Absent, the cap keeps a new finding only when it matches a prior one.
  const named = verdict.unresolvedPrior;
  const answered = named ? priorsNamed(named, priorBlocking) : verdict.findings.filter((f) => findingMatchesPrior(f, priorBlocking));
  // A standard the reviewer fails AGAIN is still blocking, however its note or location was reworded (the rubric's blocking).
  const answeredKeys = new Set(answered.map(findingKey));
  const still = [...answered, ...repeatedStandardFails(verdict.standards, priorBlocking).filter((line) => !answeredKeys.has(findingKey(line)))];
  const blockingKeys = new Set(still.map(findingKey));
  const moved = verdict.findings.filter((f) => !blockingKeys.has(findingKey(f)));
  if (moved.length === 0 && still.length === verdict.findings.length && !named) return verdict;
  return {
    ...verdict,
    verdict: still.length > 0 ? "changes_requested" : "approved",
    findings: still,
    advisories: [...(verdict.advisories ?? []), ...moved],
  };
}
