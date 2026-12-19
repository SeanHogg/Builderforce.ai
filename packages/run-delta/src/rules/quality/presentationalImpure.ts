/**
 * rules/quality/presentationalImpure.ts — `presentational-impure` (ilities.flexibility, warn; engineering standard
 * `presentational-pure`): a presentational unit (a path matching `registries.presentational.include` and no
 * `exclude` glob: by default a `components/**` `.tsx` that is not a container, layer, provider or hook file) that
 * reads context, a store or the network — it calls a `calls` callee (`useContext`, a `use…Store` hook, `fetch`) or
 * imports a module matching an `imports` pattern (an api / client module). Type-only imports never count. A
 * presentational unit takes a narrow typed props contract, so it drops into a second surface with zero edits; the
 * container / layer beside it reads context and passes props.
 *
 * Ratcheted by `stateSides`: a read already on the before side persists; only one the run introduced is reported.
 */

import type { DeltaRule, RuleInput } from '../../contract.js';
import { isTestPath, perInput, type TextView } from '../support/files.js';
import { importsOf } from '../support/imports.js';
import { globPredicate } from '../support/pathGlobs.js';
import { regexHits, stateSides, type Hit } from '../support/stateRule.js';

interface Compiled {
    isPresentational(path: string): boolean;
    /** ONE alternation of every `calls` source, followed by its `(`; group 1 is the callee. */
    call: RegExp;
    imports: readonly RegExp[];
}

const compiled = (input: RuleInput): Compiled => perInput(input, 'presentational', () => {
    const spec = input.registries.presentational;
    return {
        isPresentational: globPredicate(spec),
        call: new RegExp(String.raw`(?<![\w$])(${spec.calls.map((c) => `(?:${c})`).join('|')})\s*\(`, 'g'),
        imports: spec.imports.map((s) => new RegExp(s)),
    };
});

function hitsOf(view: TextView, input: RuleInput): Hit[] {
    const { call, imports } = compiled(input);
    const hits: Hit[] = [];
    for (const { offset, match } of regexHits(call, view.bare)) {
        hits.push({ offset, length: match[1]!.length, key: `call:${match[1]}`, params: { reads: match[1]! } });
    }
    for (const i of importsOf(view)) {
        if (i.typeOnly || !imports.some((re) => re.test(i.specifier))) continue;
        hits.push({ offset: i.offset, length: i.length, key: `import:${i.specifier}`, params: { reads: i.specifier } });
    }
    return hits;
}

export const presentationalImpure: DeltaRule = {
    id: 'presentational-impure',
    version: 1,
    dimension: 'ilities.flexibility',
    reads: ['content'],
    derive(input) {
        const isPresentational = (p: string) => !isTestPath(p) && compiled(input).isPresentational(p);
        return stateSides(presentationalImpure, { files: isPresentational, hits: hitsOf, severity: 'warn' }, input);
    },
};
