/**
 * efficiency/rules/hotspot.ts — `efficiency.hotspot`: the code under a budgeted path prefix holds more CPU self time than its
 * budget (span bookkeeping at 10.5% of self time against 5%).
 *
 * Each module is assigned to its LONGEST matching prefix in `budgets.hotspotSelfShare`, and a prefix's budget caps the TOTAL
 * self share of every module assigned to it: 10.5% split across files under one 5% prefix is still over budget. One finding
 * per over-budget prefix, located at its largest module (the place to start); `share` is the prefix's total, and `modules`
 * says how many contributed when more than one did.
 *
 * Nothing is passed without being judged: the self share of modules under NO budgeted prefix goes into one `unmeasured`
 * entry (reason and location `module-unbudgeted`, params: the total unjudged `share` and the `modules` count), so the
 * rule is never reported `measured` while part of the profile went unjudged. An absent profile is not
 * measured (`missing:profile`); absent or empty share budgets are not measured (`budget-absent`).
 */

import { compareStr } from '../../engine/text.js';
import type { EfficiencyFinding, EfficiencyRule, EfficiencyRuleResult, ModuleSelfTime } from '../contract.js';
import { efficiencyFinding, roundParam, stableSum } from '../finding.js';

/** The unmeasured entry's reason code and location for the profile share no budget judged. */
export const MODULE_UNBUDGETED = 'module-unbudgeted';

/** The longest budgeted prefix of `module`, or `undefined`. Ties cannot occur: equal-length prefixes of one string are equal. */
export function budgetPrefixOf(module: string, prefixes: readonly string[]): string | undefined {
    let best: string | undefined;
    for (const prefix of prefixes) if (module.startsWith(prefix) && (best === undefined || prefix.length > best.length)) best = prefix;
    return best;
}

/** The modules assigned to each prefix (by longest match), and those under none. */
function assign(modules: readonly ModuleSelfTime[], prefixes: readonly string[]) {
    const byPrefix = new Map<string, ModuleSelfTime[]>();
    const unbudgeted: ModuleSelfTime[] = [];
    for (const m of modules) {
        const prefix = budgetPrefixOf(m.module, prefixes);
        if (prefix === undefined) unbudgeted.push(m);
        else byPrefix.set(prefix, [...(byPrefix.get(prefix) ?? []), m]);
    }
    return { byPrefix, unbudgeted };
}

/** The prefix's largest module: weight descending, then name — the profile's own order, independent of input order. */
const largest = (members: readonly ModuleSelfTime[]): ModuleSelfTime =>
    [...members].sort((a, b) => b.samples - a.samples || compareStr(a.module, b.module))[0]!;

export const hotspot: EfficiencyRule<'profile' | 'budgets'> = {
    id: 'efficiency.hotspot',
    version: 2,
    severity: 'warn',
    needs: ['profile', 'budgets'],
    derive({ profile, budgets }) {
        const shares = budgets.hotspotSelfShare;
        const prefixes = shares ? Object.keys(shares).sort(compareStr) : [];
        if (!shares || prefixes.length === 0) return { findings: [], unmeasured: [{ reason: 'budget-absent' }] };
        const { byPrefix, unbudgeted } = assign(profile.selfByModule, prefixes);
        const findings: EfficiencyFinding[] = [];
        for (const prefix of prefixes) {
            const members = byPrefix.get(prefix);
            const budget = shares[prefix];
            if (!members || budget === undefined) continue;
            const share = stableSum(members.map((m) => m.share));
            if (share <= budget) continue;
            const params = { share: roundParam(share), budget, prefix, ...(members.length > 1 ? { modules: members.length } : {}) };
            findings.push(efficiencyFinding(hotspot, largest(members).module, params, { anchorKind: 'file' }));
        }
        const unmeasured: NonNullable<EfficiencyRuleResult['unmeasured']> = unbudgeted.length === 0 ? [] : [{
            reason: MODULE_UNBUDGETED,
            location: MODULE_UNBUDGETED,
            params: { share: roundParam(stableSum(unbudgeted.map((m) => m.share))), modules: unbudgeted.length },
        }];
        return { findings, unmeasured };
    },
};
