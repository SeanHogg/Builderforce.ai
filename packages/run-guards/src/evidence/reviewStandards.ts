/**
 * The reviewer's per-standard rubric (`docs/specs/engineering-standards.md` §2.3): WHICH standards the reviewer answers
 * ({@link reviewRubric} — the prompt lists exactly these), reading its answers out of a reply (only for those standards), and
 * folding a `fail` into the blocking list so the existing `reviewGate` holds the run with no new gate. Pure. The standards
 * come from THE registry (`ENGINEERING_STANDARDS`), never a copy.
 */

import { ENGINEERING_STANDARDS, isReviewedStandard, type EngineeringStandard } from "@builderforce/agent-tools";

/** One rubric answer: the standard's registry id, pass or fail, and for a fail where and why. */
export interface ReviewStandardVerdict {
  id: string;
  verdict: "pass" | "fail";
  /** `file:line` the fail points at. */
  at?: string;
  note?: string;
}

/** Which rubric the reviewer is asked: whether the change touched a UI file (false drops the UI standards; absent ⇒ unknown, kept). */
export interface ReviewRubricScope {
  uiChanged?: boolean;
}

/**
 * THE review rubric: the `review` / `rules+review` standards, in registry order, without an `appliesTo: 'ui'` one when the
 * change touched no UI file. The prompt lists these and the reply is read against these, so the two never disagree.
 */
export function reviewRubric(scope: ReviewRubricScope = {}): EngineeringStandard[] {
  return ENGINEERING_STANDARDS.filter((s) => isReviewedStandard(s) && (s.appliesTo !== "ui" || scope.uiChanged !== false));
}

const KNOWN_IDS: ReadonlySet<string> = new Set(ENGINEERING_STANDARDS.map((s) => s.id));

/** A non-empty, trimmed string, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** One entry read, or the reason it was refused. */
function readEntry(entry: unknown, index: number, rubric: ReadonlySet<string>): ReviewStandardVerdict | string {
  const where = `standards[${index}]`;
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return `${where}: not an object`;
  const record = entry as Record<string, unknown>;
  const id = text(record.id);
  if (!id) return `${where}: missing id`;
  if (!KNOWN_IDS.has(id)) return `${where}: unknown id "${id}"`;
  // A rules-decided standard is the pipeline's to decide, and a UI one is not asked of a change with no UI file.
  if (!rubric.has(id)) return `${where}: "${id}" is not in the review rubric`;
  const verdict = typeof record.verdict === "string" ? record.verdict.trim().toLowerCase() : "";
  if (verdict !== "pass" && verdict !== "fail") return `${where}: verdict must be pass or fail`;
  const at = text(record.at);
  const note = text(record.note);
  return { id, verdict, ...(at ? { at } : {}), ...(note ? { note } : {}) };
}

/**
 * Read the reply's `standards` value against the rubric it was asked ({@link reviewRubric} for `scope`). Not an array (an old
 * reviewer sends none) ⇒ nothing, and nothing ignored. An entry for a standard outside the rubric, or a malformed one, is never
 * silently dropped: its reason goes to `ignored` for the caller to report.
 */
export function readReviewStandards(raw: unknown, scope: ReviewRubricScope = {}): { standards: ReviewStandardVerdict[]; ignored: string[] } {
  const standards: ReviewStandardVerdict[] = [];
  const ignored: string[] = [];
  if (!Array.isArray(raw)) return { standards, ignored };
  const rubric = new Set(reviewRubric(scope).map((s) => s.id));
  raw.forEach((entry, index) => {
    const read = readEntry(entry, index, rubric);
    if (typeof read === "string") ignored.push(read);
    else standards.push(read);
  });
  return { standards, ignored };
}

/** One blocking line per `fail`: `<id>: <note> (<at>)`, leaving out the parts that are absent. */
export function standardFailsAsBlocking(standards: readonly ReviewStandardVerdict[]): string[] {
  return standards.filter((s) => s.verdict === "fail").map(standardBlockingLine);
}

function standardBlockingLine(s: ReviewStandardVerdict): string {
  return `${s.id}${s.note ? `: ${s.note}` : ""}${s.at ? ` (${s.at})` : ""}`;
}

/** Whether a blocking line is a fail of the standard `id` ({@link standardFailsAsBlocking}'s `<id>`, `<id>: …`, `<id> (…)`). */
const isFailOf = (line: string, id: string): boolean => line === id || line.startsWith(`${id}:`) || line.startsWith(`${id} (`);

/**
 * The blocking lines of this round's standards fails whose standard ALSO failed in a prior round: the reviewer answering
 * "fail" again for that standard is its own statement the prior blocker is unresolved, whatever the new wording or location.
 */
export function repeatedStandardFails(standards: readonly ReviewStandardVerdict[] | undefined, priorBlocking: readonly string[]): string[] {
  return (standards ?? [])
    .filter((s) => s.verdict === "fail" && priorBlocking.some((line) => isFailOf(line, s.id)))
    .map(standardBlockingLine);
}
