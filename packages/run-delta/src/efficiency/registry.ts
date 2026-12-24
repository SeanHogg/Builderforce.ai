/**
 * efficiency/registry.ts — THE efficiency rule rows and the analyzer that runs them over one run's execution evidence. The
 * analyzer loops over the rows: a new check is one row here plus its file, never a branch on a rule id.
 *
 * A rule whose `needs` are not all present is `unmeasured` with `missing:<field>` (the first absent field, in `needs` order);
 * a rule that ran but could not measure part of its scope reports those parts itself. A rule with ANY unmeasured entry is
 * absent from `measured` — not measuring never reads as a pass. Output order is stable whatever the input order. Pure.
 */

import { compareStr } from '../engine/text.js';
import type { EfficiencyInput, EfficiencyInputWith, EfficiencyReport, EfficiencyRule, EfficiencyUnmeasured } from './contract.js';
import { cardinalityExceeded } from './rules/cardinalityExceeded.js';
import { hotspot } from './rules/hotspot.js';
import { orchestrationShare } from './rules/orchestrationShare.js';
import { sinkWriteAmplification } from './rules/sinkWriteAmplification.js';
import { undeclaredOperation } from './rules/undeclaredOperation.js';

export const EFFICIENCY_RULES: readonly EfficiencyRule[] = [
    cardinalityExceeded,
    undeclaredOperation,
    sinkWriteAmplification,
    orchestrationShare,
    hotspot,
];

/** The rule ids, for a host's coverage or standards wiring. */
export const EFFICIENCY_RULE_IDS: readonly string[] = EFFICIENCY_RULES.map((r) => r.id);

function hasNeeds<K extends keyof EfficiencyInput>(input: EfficiencyInput, needs: readonly K[]): input is EfficiencyInputWith<K> {
    return needs.every((k) => input[k] !== undefined);
}

const byUnmeasured = (a: EfficiencyUnmeasured, b: EfficiencyUnmeasured): number =>
    compareStr(a.ruleId, b.ruleId) || compareStr(a.location ?? '', b.location ?? '') || compareStr(a.reason, b.reason);

export function analyzeRunEfficiency(input: EfficiencyInput, rules: readonly EfficiencyRule[] = EFFICIENCY_RULES): EfficiencyReport {
    const report: EfficiencyReport = { findings: [], measured: [], unmeasured: [] };
    for (const rule of rules) {
        if (!hasNeeds(input, rule.needs)) {
            const absent = rule.needs.find((k) => input[k] === undefined);
            report.unmeasured.push({ ruleId: rule.id, reason: `missing:${String(absent)}` });
            continue;
        }
        const result = rule.derive(input);
        report.findings.push(...result.findings);
        const gaps = result.unmeasured ?? [];
        for (const gap of gaps) report.unmeasured.push({ ruleId: rule.id, ...gap });
        if (gaps.length === 0) report.measured.push(rule.id);
    }
    report.findings.sort((a, b) => compareStr(a.ruleId, b.ruleId) || compareStr(a.location, b.location) || compareStr(a.identity.id, b.identity.id));
    report.measured.sort(compareStr);
    report.unmeasured.sort(byUnmeasured);
    return report;
}
