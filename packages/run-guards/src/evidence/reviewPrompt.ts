/**
 * THE independent review's prompt (PRD 45 OD-1), beside the {@link ReviewVerdict} it asks for, so every
 * surface's review gate asks the same question (`docs/specs/engineering-standards.md` §2.3). It lists the
 * reviewed engineering standards from THE registry and asks for one pass/fail answer per standard. Pure.
 */

import { reviewRubric } from "./reviewStandards.js";
import { MAX_BLOCKING_REVIEW_ROUNDS } from "./reviewVerdict.js";

/**
 * The review prompt's diff budget: beyond this the reviewer is shown only WHOLE per-file
 * chunks (split on `diff --git`) that fit the budget, then the remaining files by name and
 * a note that the view is partial — a wall-sized change cannot overflow the review
 * sub-run's context, and no single file is ever half-shown. The verdict's `diffHash` is
 * still computed over the FULL diff (`hashDiff(input.diff)`), so the gate's stale-diff
 * check is unaffected — only what the reviewer reads is capped.
 */
export const REVIEW_DIFF_BUDGET_CHARS = 60_000;

/** A diff split into its per-file chunks (on `diff --git`, separators kept). */
const diffChunks = (diff: string): string[] => diff.split(/(?=^diff --git )/m);

/** The path a per-file chunk names (`diff --git a/<path> b/…`), or undefined for text before the first file. */
const chunkPath = (chunk: string): string | undefined => /^diff --git a\/(.+?) b\//.exec(chunk)?.[1];

/** The files a unified diff touches, in diff order: what a host reads to say whether the change touched a UI file. */
export function reviewDiffPaths(diff: string): string[] {
  return diffChunks(diff).map(chunkPath).filter((path): path is string => path !== undefined);
}

/**
 * Budget the diff for the reviewer's prompt: include whole per-file chunks (split on
 * `diff --git`, separators kept) until the budget runs out, then list the remaining
 * files by name and state the view is partial. Returns the full diff when it fits.
 */
export function budgetReviewDiff(diff: string, budget = REVIEW_DIFF_BUDGET_CHARS): string {
  if (diff.length <= budget) return diff;
  const chunks = diffChunks(diff);
  const kept: string[] = [];
  let used = 0;
  let i = 0;
  for (; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    if (used + chunk.length > budget && kept.length > 0) break;
    if (used + chunk.length > budget && kept.length === 0) {
      // A single chunk bigger than the whole budget: keep it truncated rather than nothing.
      kept.push(chunk.slice(0, budget));
      used = budget;
      i++;
      break;
    }
    kept.push(chunk);
    used += chunk.length;
  }
  const rest = chunks.slice(i);
  const names = rest.map((c) => chunkPath(c) ?? c.split("\n", 1)[0]).filter(Boolean);
  const omitted =
    names.length > 0
      ? `\n… [partial view: ${used} of ${diff.length} chars shown — ${names.length} file(s) omitted entirely: ${names.join(", ")}]`
      : `\n… [partial view: ${used} of ${diff.length} chars shown]`;
  return kept.join("") + omitted;
}

/** The rubric: one `- <id>: <text>` line per standard of {@link reviewRubric} (the same list the reply is read against). */
function rubricLines(uiChanged: boolean | undefined): string[] {
  return reviewRubric({ uiChanged }).map((s) => `- ${s.id}: ${s.text}`);
}

/**
 * The review sub-run's prompt. Blocking and advisory are separate lists so a speculative
 * nit cannot refuse the push. A re-review is handed the previous round's blocking findings
 * and asked to resolve those, not to start blank; at and past the cap it is additionally
 * asked for a structured resolution answer (`unresolved` indices) so the code-side cap can
 * trust which prior blockers it says remain, instead of guessing by text similarity.
 * It also asks for the standards rubric: one pass/fail per reviewed standard, a fail naming file:line.
 */
export function reviewPrompt(input: {
  diff: string;
  evidence: string;
  priorBlocking?: readonly string[];
  round?: number;
  /** Whether the change touched a UI file (the host decides it with the UI path registry); false drops the UI standards. */
  uiChanged?: boolean;
}): string {
  const prior = (input.priorBlocking ?? []).filter((f) => f.trim());
  const diff = budgetReviewDiff(input.diff);
  const lines = [
    "You are reviewing a change before it ships. Review ONLY the diff and the check evidence below — do not trust any narration of what was done.",
    "",
    "## Diff",
    diff,
    "",
    "## Evidence",
    input.evidence,
    "",
    'Reply with a JSON object: {"blocking": string[], "advisory": string[]' +
      (prior.length ? ', "unresolved": number[]' : "") +
      ', "standards": [{"id": string, "verdict": "pass" | "fail", "at"?: "file:line", "note"?: string}]' +
      "}.",
    "Blocking: a defect that would ship broken behaviour, data loss, a security hole, a failing build or test, or a stated requirement left unmet. Each one names file:line and the failure scenario.",
    'Advisory: style, speculative "may not", hardening and documentation gaps.',
    "Report EVERY blocking defect you can see in this ONE pass — the author fixes them together; there is no later round for defects visible now.",
    "Be EXHAUSTIVE across the WHOLE diff, not just the most severe spot: a single push is the ONLY chance to surface a defect, so stopping after the first one leaves the rest to a later round the author will not get. Sweep every changed file, every hunk, every edge (CRLF, empty input, missing files, flag forms) before you reply.",
    "",
    "## Standards rubric",
    'Answer each standard below in "standards": one entry per standard, by its id, "pass" or "fail". A fail names the file:line in "at" and says why in "note"; a fail blocks the push. Answer ONLY the standards listed here: any other id is ignored.',
    ...rubricLines(input.uiChanged),
  ];
  if (prior.length) {
    lines.push(
      "",
      "These blocking findings were raised last round:",
      ...prior.map((f, i) => `${i + 1}. ${f}`),
      "For each, say whether the current diff resolves it. Raise a NEW blocking finding only if the change since then introduced it, or it is severe (data loss / security / broken build).",
      'In "unresolved" list the 1-based numbers of the findings above that are STILL unresolved in this diff (empty array if all are resolved).',
    );
  }
  if ((input.round ?? 1) >= MAX_BLOCKING_REVIEW_ROUNDS) {
    lines.push(
      "",
      "This review is resolution-only: only an unresolved prior blocking finding may block. Anything new is advisory. A standard that failed last round and still fails keeps blocking: answer it \"fail\" again; a standard failing for the first time is advisory.",
    );
  }
  return lines.join("\n");
}
