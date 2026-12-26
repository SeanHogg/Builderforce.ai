/**
 * rules/support/brackets.ts — every bracket pair of one source, from ONE stack pass, so a rule that asks for the
 * partner of many brackets stays linear. `matchClose` / `matchOpen` walk the text again for each one, to its very end
 * when nothing closes it: they are for a short fragment, never for a whole file.
 */

import type { TextView } from './files.js';

/** Offset → the offset of its partner bracket; -1 where there is no bracket, or none closes it. */
export type BracketPairs = Int32Array;

/** `(`, `[` and `{`, and the opener of `)`, `]` and `}`, by char code: compared once per char of the source. */
const OPENS = [40, 91, 123] as const;
const openerOf = (code: number): number => (code === 41 ? 40 : code === 93 ? 91 : code === 125 ? 123 : 0);

/** The pairs `matchClose` / `matchOpen` would find: a closer that does not fit leaves every open bracket unpaired. */
export function bracketPairs(bare: string): BracketPairs {
    const pairs = new Int32Array(bare.length).fill(-1);
    let open: number[] = [];
    for (let i = 0; i < bare.length; i++) {
        const code = bare.charCodeAt(i);
        if (code === OPENS[0] || code === OPENS[1] || code === OPENS[2]) { open.push(i); continue; }
        const opener = openerOf(code);
        if (opener === 0) continue;
        const at = open.pop();
        if (at === undefined) continue;
        if (bare.charCodeAt(at) !== opener) { open = []; continue; }
        pairs[at] = i;
        pairs[i] = at;
    }
    return pairs;
}

/**
 * Opener → the closer that brings the depth back to where it was, whatever its kind; -1 if none. For `bare` text, computed
 * once: what a scan that only COUNTS brackets (`chainEnd`, `statementTailEnd`) would find.
 */
export function levelClosesOf(view: TextView): BracketPairs {
    return view.memo('levelCloses:bare', () => {
        const { bare } = view, closes = new Int32Array(bare.length).fill(-1), open: number[] = [];
        for (let i = 0; i < bare.length; i++) {
            const code = bare.charCodeAt(i);
            if (code === OPENS[0] || code === OPENS[1] || code === OPENS[2]) { open.push(i); continue; }
            const at = openerOf(code) === 0 ? undefined : open.pop();
            if (at !== undefined) closes[at] = i;
        }
        return closes;
    });
}

/** {@link bracketPairs} of a view's `structure`, computed once. */
export function bracketsOf(view: TextView): BracketPairs {
    return view.memo('bracketPairs', () => bracketPairs(view.structure));
}

const bareBracketsOf = (view: TextView): BracketPairs => view.memo('bracketPairs:bare', () => bracketPairs(view.bare));

/** The offset closing the opener at `open` in a view's `bare` text; -1 if unclosed. */
export const closeOf = (view: TextView, open: number): number => bareBracketsOf(view)[open] ?? -1;

/** The offset opening the closer at `close` in a view's `bare` text; -1 if none. */
export const openOf = (view: TextView, close: number): number => bareBracketsOf(view)[close] ?? -1;
