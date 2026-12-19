/**
 * run-delta/standardsLedger.ts — the PASS/FAIL ledger of the engineering standards (D8 §2.5), built by the PIPELINE before a run
 * hands back, so the checklist is never left to the model's goodwill. One row per standard:
 *   - a `rules` standard FAILS on any fresh, actionable finding of its rule ids; `at` is each finding's `file:line`;
 *   - a `review` standard takes the reviewer's verdict (run-guards `ReviewVerdict.standards`); with no review yet it is `pending`;
 *   - a `rules+review` standard fails on either, passes when the rules are clean and the reviewer passed it, else `pending`;
 *   - an `appliesTo: 'ui'` standard is `n/a` when no UI file changed and its rules found nothing;
 *   - a standard whose rules found nothing but did not all measure (`unmeasured`), or whose findings were cut (`truncated`), is
 *     `pending` with `undecided` saying which — never a would-be `pass`.
 *
 * The standards are HANDED IN (the host passes `@builderforce/agent-tools`' `ENGINEERING_STANDARDS`): agent-tools' delta
 * adapters already restate this package's shapes rather than import it, and the registry's shape is restated here the same way
 * ({@link LedgerStandard}; `standardsLedger.test.ts` holds the two together). Read by the fix prompt (`fixTurnPrompt` groups its
 * findings under the standard they fail) and the stored summary (`summarizeRunDelta`). Pure.
 */

import { DEFAULT_REGISTRIES } from './registry/defaults.js';
import { uiPathPredicate, type GlobSpec } from './rules/support/pathGlobs.js';
import { MAX_SUMMARY_SURVIVORS } from './summaryCaps.js';

/** One standard as the ledger reads it — structurally agent-tools' `EngineeringStandard`. */
export interface LedgerStandard {
    id: string;
    decidedBy: { kind: 'rules' | 'review' | 'rules+review'; ruleIds?: readonly string[] };
    appliesTo?: 'ui';
}

export type StandardVerdict = 'pass' | 'fail' | 'pending' | 'n/a';

/**
 * Why a `pending` row is undecided when its rules found nothing: `not-measured` (one of its rules did not measure this run —
 * `notMeasured` names them), or `truncated` (the report dropped findings past its page, so a clean page proves nothing).
 * Absent on a pending row: it awaits the reviewer's answer (and on every row stored before this field existed).
 */
export type StandardUndecided = 'not-measured' | 'truncated';

export interface StandardsLedgerRow {
    id: string;
    verdict: StandardVerdict;
    /** Set only on a `pending` row whose RULES could not decide it ({@link StandardUndecided}). */
    undecided?: StandardUndecided;
    /** With `undecided: 'not-measured'`: the standard's rule ids the run did not measure. */
    notMeasured?: string[];
    /**
     * The failing `file:line`s, unique (rule findings first, then the reviewer's), at most {@link MAX_SUMMARY_SURVIVORS} (the
     * row is stored with the run); empty unless the row fails.
     */
    at: string[];
    /**
     * How many unique failing locations there were in all, `at` plus those past the cap. Set on every failing row; absent on
     * the others and on a row stored before it existed, where `at.length` is the total.
     */
    atTotal?: number;
}

/** A fresh, actionable finding as the ledger reads it (`SessionFinding` is one). */
export interface LedgerFinding {
    ruleId: string;
    files: readonly string[];
    line?: number;
}

/** One reviewer answer (structurally run-guards' `ReviewStandardVerdict`; this package does not import run-guards). */
export interface LedgerReviewAnswer {
    id: string;
    verdict: 'pass' | 'fail';
    at?: string;
}

export interface StandardsLedgerInput {
    standards: readonly LedgerStandard[];
    /** The run's FRESH, ACTIONABLE findings (`actionableFindings`). */
    findings: readonly LedgerFinding[];
    /** The reviewer's per-standard answers; absent ⇒ no review yet, so every reviewed standard is `pending`. */
    review?: readonly LedgerReviewAnswer[];
    changedFiles: readonly string[];
    /** Which files are UI (the `ui` registry the UI rules read, the repo's widened one where the host has it). Default: {@link DEFAULT_REGISTRIES}. */
    ui?: GlobSpec;
    /**
     * The rule ids the run did NOT measure (`sessionReport`'s `unmeasured`, over {@link ledgerRuleIds}). A rules-decided standard
     * with no finding and one of these is `pending` / `not-measured`, never a pass. Absent: the caller vouches every rule measured.
     */
    unmeasured?: readonly string[];
    /** The findings were cut at a page (`SessionDeltaReport.truncated`): a clean rules standard is `pending` / `truncated`. */
    truncated?: boolean;
}

/** `file:line` of a finding's first file (`file` alone without a line, `unknown file` without a file). */
export function findingAt(f: LedgerFinding): string {
    const file = f.files[0];
    if (!file) return 'unknown file';
    return f.line !== undefined ? `${file}:${f.line}` : file;
}

/** The reviewer's verdict for one standard: `pending` when there is no review, or the review does not answer it. */
function reviewVerdict(id: string, review: readonly LedgerReviewAnswer[] | undefined): { verdict: 'pass' | 'fail' | 'pending'; at: string[] } {
    const answer = review?.find((r) => r.id === id);
    if (!answer) return { verdict: 'pending', at: [] };
    return { verdict: answer.verdict, at: answer.verdict === 'fail' && answer.at ? [answer.at] : [] };
}

/** A failing row: its first {@link MAX_SUMMARY_SURVIVORS} unique locations, and how many unique locations there were in all. */
function failingRow(id: string, at: readonly string[]): StandardsLedgerRow {
    const unique = [...new Set(at)];
    return { id, verdict: 'fail', at: unique.slice(0, MAX_SUMMARY_SURVIVORS), atTotal: unique.length };
}

/** Why the rules of a standard with no finding cannot pass it, or undefined when they decide it (a pass). */
function rulesUndecided(ruleIds: readonly string[], input: StandardsLedgerInput): Pick<StandardsLedgerRow, 'undecided' | 'notMeasured'> | undefined {
    const unmeasured = new Set(input.unmeasured ?? []);
    const notMeasured = ruleIds.filter((id) => unmeasured.has(id));
    if (notMeasured.length > 0) return { undecided: 'not-measured', notMeasured };
    if (input.truncated && ruleIds.length > 0) return { undecided: 'truncated' };
    return undefined;
}

function rowOf(standard: LedgerStandard, input: StandardsLedgerInput, uiChanged: boolean): StandardsLedgerRow {
    const ruleIdList = standard.decidedBy.ruleIds ?? [];
    const ruleIds = new Set(ruleIdList);
    const ruleAt = input.findings.filter((f) => ruleIds.has(f.ruleId)).map(findingAt);
    // A UI rule's own finding is the proof a UI file changed (a repo may widen the UI globs past the ones handed in): never n/a.
    if (standard.appliesTo === 'ui' && !uiChanged && ruleAt.length === 0) return { id: standard.id, verdict: 'n/a', at: [] };
    const undecided = ruleAt.length === 0 ? rulesUndecided(ruleIdList, input) : undefined;
    if (standard.decidedBy.kind === 'rules') {
        if (ruleAt.length > 0) return failingRow(standard.id, ruleAt);
        return undecided ? { id: standard.id, verdict: 'pending', at: [], ...undecided } : { id: standard.id, verdict: 'pass', at: [] };
    }
    const reviewed = reviewVerdict(standard.id, input.review);
    if (ruleAt.length > 0 || reviewed.verdict === 'fail') return failingRow(standard.id, [...ruleAt, ...reviewed.at]);
    if (undecided) return { id: standard.id, verdict: 'pending', at: [], ...undecided };
    return { id: standard.id, verdict: reviewed.verdict, at: [] };
}

/** Every rule id the standards name, unique: what a report states coverage for (`sessionReport`'s `coverage`). */
export function ledgerRuleIds(standards: readonly LedgerStandard[]): string[] {
    return [...new Set(standards.flatMap((s) => s.decidedBy.ruleIds ?? []))];
}

/**
 * Whether a change touched a UI file: a non-test path the UI registry (`ui`, default {@link DEFAULT_REGISTRIES}) names. THE
 * `appliesTo: 'ui'` decision — the ledger marks the UI standards `n/a` without one, and the reviewer's rubric drops them the same way.
 */
export function uiFileChanged(changedFiles: readonly string[], ui: GlobSpec = DEFAULT_REGISTRIES.ui): boolean {
    return changedFiles.some(uiPathPredicate(ui));
}

/** One row per standard, in the order the standards are given. */
export function buildStandardsLedger(input: StandardsLedgerInput): StandardsLedgerRow[] {
    const uiChanged = uiFileChanged(input.changedFiles, input.ui);
    return input.standards.map((standard) => rowOf(standard, input, uiChanged));
}

/** The standard ids each rule id decides (a rule may decide more than one: duplication is search-first AND dry). */
export function standardsByRule(standards: readonly LedgerStandard[]): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const standard of standards) {
        for (const ruleId of standard.decidedBy.ruleIds ?? []) out.set(ruleId, [...(out.get(ruleId) ?? []), standard.id]);
    }
    return out;
}
