/**
 * rules/ilities/untestedChange.ts — `untested-change` (ilities.functional-suitability, warn; C7): a
 * changed implementation file (JS/TS, not a test, snapshot or `.d.ts`) whose CODE changed — comments and
 * whitespace do not count — while no test the run added or changed touches it. A test touches a file when
 * it imports it (a relative specifier resolving to it, a path-alias specifier `@/…` / `~/…` / `#…` ending
 * in its module name, or an edge in the after side's import facts). Scripts, config modules and type-only
 * modules (no runtime declaration) are not implementation (`support/implementation.ts`, shared with
 * `regression-test-missing`). One finding per file, on the after side.
 *
 * The C7 link to a ticket's acceptance criteria needs the run's ticket, which the delta input does not
 * carry; it is not part of this rule.
 *
 * Heuristic: text-level imports; WS4 call facts (test → symbol) replace it.
 */

import type { DeltaRule, RuleFinding } from '../../contract.js';
import { filePairs } from '../support/files.js';
import { heuristicFinding, ruleIdentity } from '../support/identity.js';
import { codeChanged, isImplementation } from '../support/implementation.js';
import { isTested, testedModules } from '../support/testedModules.js';

export const untestedChange: DeltaRule = {
    id: 'untested-change',
    version: 2,
    dimension: 'ilities.functional-suitability',
    reads: ['content'],
    derive(input) {
        const pairs = filePairs(input);
        const tested = testedModules(input);
        const after: RuleFinding[] = [];
        for (const p of pairs) {
            if (!isImplementation(p) || !codeChanged(p)) continue;
            if (isTested(tested, p.path)) continue;
            after.push(heuristicFinding(
                ruleIdentity(untestedChange, 'file', p.path, { members: [p.path] }),
                'warn',
                { file: p.path },
                [{ side: 'after', path: p.after.sidePath }],
            ));
        }
        return { before: [], after };
    },
};
