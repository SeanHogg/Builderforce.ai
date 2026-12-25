/**
 * rules/support/brackets.ts — every bracket pair of one source, from ONE stack pass, so a rule that asks for the
 * partner of many brackets stays linear (`matchClose` / `matchOpen` walk the text again for each one).
 */

import type { TextView } from './files.js';

/** Offset → the offset of its partner bracket; -1 where there is no bracket, or none closes it. */
export type BracketPairs = Int32Array;

const OPENER: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

/** The pairs `matchClose` / `matchOpen` would find: a closer that does not fit leaves every open bracket unpaired. */
export function bracketPairs(bare: string): BracketPairs {
    const pairs = new Int32Array(bare.length).fill(-1);
    let open: number[] = [];
    for (let i = 0; i < bare.length; i++) {
        const ch = bare[i]!;
        if (ch === '(' || ch === '[' || ch === '{') { open.push(i); continue; }
        const opener = OPENER[ch];
        if (opener === undefined) continue;
        const at = open.pop();
        if (at === undefined) continue;
        if (bare[at] !== opener) { open = []; continue; }
        pairs[at] = i;
        pairs[i] = at;
    }
    return pairs;
}

/** {@link bracketPairs} of a view's `structure`, computed once. */
export function bracketsOf(view: TextView): BracketPairs {
    return view.memo('bracketPairs', () => bracketPairs(view.structure));
}
