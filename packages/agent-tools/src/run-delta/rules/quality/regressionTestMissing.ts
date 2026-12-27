/**
 * rules/quality/regressionTestMissing.ts — `regression-test-missing` (ilities.maintainability — testability, warn; engineering
 * standard `tests-added`): the run changed BEHAVIOUR in an implementation file — its statements changed, not its
 * comments, whitespace or imports (`support/implementation.ts`, shared with `untested-change`) — and no test file the
 * run touched that pairs with it (`support/testedModules.ts`: it imports the file or is its companion by name) GAINED
 * a test whose title, or an enclosing `describe` title, starts with `registries.regressionPrefix` (`regression:`;
 * `describe('regression: x', () => it('does y'))` counts). One finding per uncovered file, on
 * the after side.
 *
 * It complements `untested-change`: a file that NO changed test touches is that rule's finding, so this rule reports
 * only a file whose tests the run did change without adding a regression test. Standard `tests-added` lists both
 * rules, so either gap fails it, and no file is reported twice for one gap.
 *
 * Ratcheted by construction: only a change the run made is read (an unchanged file, or one whose edit is only
 * comments / imports / formatting, is never reported), and only a regression test the run ADDED covers it (a
 * `regression:` test already on the before side does not).
 */

import type { DeltaRule, RuleFinding, RuleInput } from '../../contract.js';
import { filePairs, isTestPath, perInput } from '../support/files.js';
import { heuristicFinding, ruleIdentity } from '../support/identity.js';
import { behaviourChanges } from '../support/implementation.js';
import { testPairs } from '../support/testPairs.js';
import { isTested, testedModules, touchedBy, type TestedModules } from '../support/testedModules.js';

/** A test key (`describe > … > it`) whose own title or any enclosing `describe` title starts with `prefix`. */
const titled = (key: string, prefix: string): boolean => key.split(' > ').some((title) => title.startsWith(prefix));

/** What the test files that GAINED a regression test touch, together (once per input). */
function coveredModules(input: RuleInput): TestedModules {
    return perInput(input, 'regressionCovered', () => {
        const prefix = input.registries.regressionPrefix;
        const gained = new Set(testPairs(input)
            .filter((t) => [...t.after].some(([key, fact]) => !fact.container && !t.before.has(key) && titled(key, prefix)))
            .map((t) => t.path));
        const modules = new Set<string>(), aliasBases = new Set<string>();
        for (const pair of filePairs(input)) {
            if (!isTestPath(pair.path) || !gained.has(pair.path)) continue;
            const one = touchedBy(input, pair);
            for (const m of one.modules) modules.add(m);
            for (const b of one.aliasBases) aliasBases.add(b);
        }
        return { modules, aliasBases };
    });
}

export const regressionTestMissing: DeltaRule = {
    id: 'regression-test-missing',
    version: 1,
    dimension: 'ilities.maintainability',
    reads: ['content'],
    derive(input) {
        const covered = coveredModules(input), tested = testedModules(input);
        const after: RuleFinding[] = [];
        for (const p of behaviourChanges(input)) {
            // No changed test touches it at all: `untested-change` reports that file; one finding per gap, not two.
            if (!isTested(tested, p.path) || isTested(covered, p.path)) continue;
            after.push(heuristicFinding(
                ruleIdentity(regressionTestMissing, 'file', p.path, { members: [p.path] }),
                'warn',
                { file: p.path, prefix: input.registries.regressionPrefix },
                [{ side: 'after', path: p.after.sidePath }],
            ));
        }
        return { before: [], after };
    },
};
