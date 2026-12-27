/**
 * run-delta/fixPrompt.ts — the agent-facing FIX TURN instruction: what a run's own changes made worse, handed back to the run
 * for one more turn before it may end. MODEL-facing text (an agent prompt, like run-guards' `shipNudge`), not UI. Pure.
 *
 * The listed findings are grouped under the engineering standard they fail (`standardsLedger.ts`), so the model reads
 * "registry-as-data FAIL:" above the `kind-switch` finding that failed it. A finding no standard names is listed after them.
 */

import { evaluateImprovement } from '@builderforce/code/measure';
import { duplicationSummaryLine } from './engine/duplication.js';
import { consolidationSection, consolidationWork, honestyLines } from './fixPromptConsolidation.js';
import { groupInOrder } from './groupInOrder.js';
import type { ConsolidationIntent } from './intent/consolidationIntent.js';
import { SEVERITY_RANK, type SessionDeltaReport, type SessionFinding } from './session.js';
import { standardsByRule, type LedgerStandard } from './standardsLedger.js';

/** The most findings one fix prompt lists; the rest are a count. */
export const FIX_PROMPT_MAX_LINES = 20;
const PARAMS_MAX = 120;

/** Code written must be used: a fresh unused export or file is actionable whatever its severity. */
const ALWAYS_ACTIONABLE = new Set(['unused-export', 'unused-file']);

/**
 * Findings that warrant a fix turn: blocking, a fresh error/warning, or fresh unused code. Other info-level findings (e.g. a type-only
 * cycle) never do. `report.findings` holds only FRESH findings (`isFresh`), which already leaves out a duplicate group that shrank or
 * was edited in place; a consolidation run lists the surviving copies separately.
 */
export function actionableFindings(report: SessionDeltaReport): SessionFinding[] {
    return report.findings
        .filter((f) => f.blocking || f.severity === 'error' || f.severity === 'warn' || ALWAYS_ACTIONABLE.has(f.ruleId))
        .sort((a, b) => Number(b.blocking) - Number(a.blocking));
}

function detailOf(f: SessionFinding): string {
    const params = Object.entries(f.params).map(([k, v]) => `${k}=${v}`).join(', ');
    const text = [params, f.snippet?.trim()].filter(Boolean).join(' | ');
    return text.length > PARAMS_MAX ? `${text.slice(0, PARAMS_MAX - 1)}…` : text;
}

function lineOf(f: SessionFinding): string {
    const where = f.files.length ? `${f.files.join(', ')}${f.line !== undefined ? `:${f.line}` : ''}` : 'unknown file';
    const detail = detailOf(f);
    return `- [${f.blocking ? 'blocking ' : ''}${f.severity}] ${f.ruleId} — ${where}${detail ? ` — ${detail}` : ''}`;
}

/** The group a finding is listed under: the standards its rule fails (`search-first, dry`), or '' when none names it. */
const UNGROUPED = '';

/** How urgent a finding is: a blocking one first, then by severity (the session report's own rank). Lower is more urgent. */
const urgencyOf = (f: SessionFinding): number => (f.blocking ? -1 : SEVERITY_RANK[f.severity]);

/**
 * The groups in the order they are listed: the group holding the most urgent finding first, then the named groups before the
 * ungrouped findings, then the order their first finding is listed.
 */
function groupOrder(listed: readonly SessionFinding[], groupOf: (f: SessionFinding) => string): string[] {
    const first = new Map<string, number>();
    const urgency = new Map<string, number>();
    listed.forEach((f, index) => {
        const group = groupOf(f);
        if (!first.has(group)) first.set(group, index);
        urgency.set(group, Math.min(urgency.get(group) ?? Number.POSITIVE_INFINITY, urgencyOf(f)));
    });
    return [...first.keys()].sort((a, b) => urgency.get(a)! - urgency.get(b)!
        || Number(a === UNGROUPED) - Number(b === UNGROUPED)
        || first.get(a)! - first.get(b)!);
}

/**
 * The listed findings under the standard(s) each fails ({@link groupOrder}). With no standards handed in, or no finding a
 * standard names, the plain list — no headings.
 */
function groupedLines(listed: readonly SessionFinding[], standards: readonly LedgerStandard[] | undefined): string[] {
    if (!standards) return listed.map(lineOf);
    const byRule = standardsByRule(standards);
    const groupOf = (f: SessionFinding): string => byRule.get(f.ruleId)?.join(', ') ?? UNGROUPED;
    const order = groupOrder(listed, groupOf);
    if (order.length === 1 && order[0] === UNGROUPED) return listed.map(lineOf);
    return groupInOrder(order, listed, groupOf).flatMap(({ group, items }) => [
        group === UNGROUPED ? 'Other findings:' : `${group} FAIL:`,
        ...items.map(lineOf),
    ]);
}

export interface FixTurnOptions {
    /** The run was already told once that duplication could not be measured: do not say it again. */
    unmeasuredReported?: boolean;
    /** The engineering standards registry the host hands in (agent-tools' `ENGINEERING_STANDARDS`); absent ⇒ the plain list, no headings. */
    standards?: readonly LedgerStandard[];
}

/** The instruction that sends the run back to fix what it introduced (and, on a consolidation run, the copies that survive); null when nothing is actionable. */
export function fixTurnPrompt(
    report: SessionDeltaReport, round: number, maxRounds: number, intent?: ConsolidationIntent, opts: FixTurnOptions = {},
): string | null {
    const items = actionableFindings(report);
    const work = consolidationWork(report, intent, opts.unmeasuredReported);
    // Only host measurements control repairs. Agent-supplied comparisons never authorize a turn.
    const metrics = [{ name: 'newActionable', before: 0, after: items.length, target: 0 }];
    const d = report.duplication;
    if (work && d?.measured) {
        metrics.push({ name: 'duplicateGroups', before: d.scopeBefore.groups, after: d.scopeAfter.groups, target: 0 });
    }
    const decision = evaluateImprovement(metrics, Math.max(0, maxRounds - round + 1));
    if (decision.next === 'exhausted') return null;
    // Explicitly named copies may lie outside the measured file scope.
    const consolidating = work && (work.unmeasured || work.survivors.length > 0 || d?.scopeAfter.groups);
    if (decision.next === 'accept' && !consolidating) return null;
    const out: string[] = consolidating ? [...consolidationSection(work, round, maxRounds)] : [];
    if (items.length > 0) {
        const listed = items.slice(0, FIX_PROMPT_MAX_LINES);
        const more = items.length - listed.length;
        if (consolidating) out.push('');
        out.push(
            `Your changes in this run introduced ${items.length} problem${items.length === 1 ? '' : 's'} compared with where the run started (fix round ${round} of ${maxRounds}):`,
            ...groupedLines(listed, opts.standards),
            ...(more > 0 ? [`…and ${more} more`] : []),
            '',
            'Fix them in the files you touched. Do not suppress, skip or delete checks, tests or rules to make them go away. Then finish.',
        );
    }
    if (round >= maxRounds && items.length > 0) out.push('If one cannot be fixed here, say which and why in your final answer.');
    if (!work && report.counts.persisting > 0) out.push(`(${report.counts.persisting} older problems already existed before this run; they are not yours to fix.)`);
    out.push(...honestyLines(report, work, round, maxRounds));
    if (report.duplication) out.push(duplicationSummaryLine(report.duplication));
    return out.join('\n');
}
