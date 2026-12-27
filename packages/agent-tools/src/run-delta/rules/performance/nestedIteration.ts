/**
 * rules/performance/nestedIteration.ts — `nested-iteration` (performance, warn; C6.1): a quadratic
 * shape inside a collection iteration (a loop or a callback scan) of a changed non-test JS/TS file:
 *
 *  - a callback scan (`.find`, `.filter`, `.some`, …) inside it — a lookup per element (use a Map/Set);
 *  - `.includes` / `.indexOf` inside it on a receiver known to be a collection (the outer one, or one
 *    the file iterates elsewhere);
 *  - a loop over the SAME collection as the outer one.
 *
 * An inner iteration over something DERIVED from the outer element (`items.map(i => i.tags.map(…))`, a
 * tree walk, linear overall) is not reported. Each inner site is reported once, against its innermost
 * enclosing iteration, found by ONE stack sweep over the position-sorted spans (bodies nest, so the
 * enclosing ones are exactly the open spans on the stack): O(n log n), never pairwise.
 *
 * Heuristic: text-level, no types; WS4 tree-sitter body facts replace it.
 */

import type { DeltaRule } from '../../contract.js';
import { isJsPath, isTestPath, type TextView } from '../support/files.js';
import { innermostEnclosing, isOuterIteration, iterationsOf, mentions } from '../support/iteration.js';
import { stateSides, type Hit } from '../support/stateRule.js';

function hitsOf(view: TextView): Hit[] {
    const all = iterationsOf(view);
    const outers = all.filter(isOuterIteration);
    const iterated = new Set(outers.map((it) => it.root).filter(Boolean));
    const outerOf = innermostEnclosing(all, outers);
    const hits: Hit[] = [];
    for (const inner of all) {
        const outer = outerOf.get(inner);
        if (!outer || mentions(inner.collection, outer.bindings)) continue;
        const sameCollection = inner.root !== '' && inner.root === outer.root;
        const quadratic = inner.scan
            ? inner.callback || sameCollection || (inner.root !== '' && iterated.has(inner.root))
            : sameCollection;
        if (!quadratic) continue;
        hits.push({
            offset: inner.offset, length: Math.max(1, inner.from - inner.offset),
            key: `${outer.kind}>${inner.kind}:${inner.root}`,
            params: { loop: outer.kind, call: inner.kind, ...(inner.root ? { collection: inner.root } : {}) },
        });
    }
    return hits;
}

export const nestedIteration: DeltaRule = {
    id: 'nested-iteration',
    version: 1,
    dimension: 'performance',
    reads: ['content'],
    derive(input) {
        return stateSides(nestedIteration, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf, severity: 'warn' }, input);
    },
};
