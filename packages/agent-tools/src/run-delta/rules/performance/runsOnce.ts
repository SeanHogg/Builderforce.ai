/**
 * rules/performance/runsOnce.ts — whether work found inside a loop runs once all the same: kept after the first
 * turn, or done on the turn that leaves the loop. Text over masked source, for `superlinear-in-loop`.
 */

import { bracketsOf, type BracketPairs } from '../support/brackets.js';
import { namesOf, PATH, pathOf, within } from '../support/declarations.js';
import type { TextView } from '../support/files.js';
import { isControlHead } from '../support/functions.js';
import type { LoopScope } from '../support/loopScope.js';
import { startsStatement } from '../support/statements.js';

/** How far before and after the work its surroundings are read. */
export const NEARBY = 160;
/** How far back an `if` around the work is looked for, and how far on an exit after it. */
const MAX_GUARD = 400;
const MAX_REST = 1000;

/** The work's span. */
interface Work {
    offset: number;
    to: number;
}

/** The text just before the work. */
export const lead = (view: TextView, work: Work): string => view.structure.slice(Math.max(0, work.offset - NEARBY), work.offset);

/** An `if` whose branch `[from, to)` holds the work, and its condition. */
export interface Guard {
    condition: string;
    from: number;
    to: number;
}

/** The `if (…)`s whose first branch, inside the loop, the work is in, the nearest last. */
export function guardsOf(view: TextView, work: Work, loop: LoopScope): Guard[] {
    const bare = view.structure, pairs = bracketsOf(view), start = Math.max(loop.from, work.offset - MAX_GUARD);
    const out: Guard[] = [];
    for (const m of bare.slice(start, work.offset).matchAll(/(?<![\w$.])if\s*\(/g)) {
        const open = start + m.index + m[0].length - 1, close = pairs[open]!;
        if (close < 0 || close >= work.offset) continue;
        const body = close + 1 + /^\s*/.exec(bare.slice(close + 1, work.offset))![0].length;
        const to = bare[body] === '{' ? pairs[body]! : /[;{}]/.test(bare.slice(body, work.offset)) ? -1 : Math.min(bare.length, work.to + NEARBY);
        if (to > work.offset) out.push({ condition: bare.slice(open + 1, close), from: body, to });
    }
    return out;
}

// ── kept ─────────────────────────────────────────────────────────────────────────────────────────────────

/** `!cache.has(k)`, `!cache.get(k)`, `cache.get(k) === undefined`. */
const MISSING_KEY = new RegExp(`!\\s*(${PATH})\\s*\\.\\s*(?:has|get)\\s*\\(|(?<![\\w$.])(${PATH})\\.get\\s*\\([^()]*\\)\\s*={2,3}\\s*(?:undefined|null)\\b`, 'g');

/** `if (!cache.has(k)) … cache.set(k, …)`: the work is done once per key and kept. */
const fillsCache = (view: TextView, { condition, from, to }: Guard): boolean =>
    [...condition.matchAll(MISSING_KEY)].some((m) => within(namesOf(view).changed, pathOf(m[1] ?? m[2]!), from, to, ['set']));

/** `sorted ??= …`, `sorted = sorted ?? …`, `if (!sorted) sorted = …` or a filled cache: only the first turn does the work. */
function isMemoised(view: TextView, work: Work, loop: LoopScope): boolean {
    const before = lead(view, work);
    if (guardsOf(view, work, loop).some((guard) => fillsCache(view, guard))) return true;
    if (!/(?:=|\?\?|\|\|)\s*$/.test(before)) return false;
    if (/(?:\?\?|\|\|)=\s*$/.test(before)) return true;
    const [, name, again] = /(?<![\w$.])([\w$.]+)\s*=\s*(?:([\w$.]+)\s*(?:\?\?|\|\|)\s*)?$/.exec(before) ?? [];
    if (!name) return false;
    return again === name || [...before.matchAll(/\bif\s*\(\s*(!?)\s*([\w$.]+)\s*(={2,3}\s*(?:undefined|null)\b)?/g)]
        .some((guard) => guard[2] === name && (guard[1] === '!' || guard[3] !== undefined));
}

// ── on the way out ───────────────────────────────────────────────────────────────────────────────────────

/** Whether the statement keyword at `at` runs whenever its block does: not `if (…) return`, not `else return`. */
function isUnconditional(bare: string, pairs: BracketPairs, at: number): boolean {
    const before = bare.slice(Math.max(0, at - NEARBY), at).trimEnd();
    const close = Math.max(0, at - NEARBY) + before.length - 1;
    if (before.endsWith(')') && pairs[close]! >= 0 && isControlHead(bare, pairs[close]!)) return false;
    return startsStatement(bare, at);
}

/** The closing brace of the block around `from`, when it is a `switch` body; -1 otherwise. */
function switchEnd(bare: string, pairs: BracketPairs, from: number, limit: number): number {
    for (let i = from; i < limit; i++) {
        const partner = pairs[i]!;
        if (partner > i) { i = partner; continue; }
        if (partner < 0) continue;
        return /\bswitch\s*\([^{}]*\)\s*$/.test(bare.slice(Math.max(0, partner - NEARBY), partner)) ? i : -1;
    }
    return -1;
}

/** Whether the turn that does the work is the loop's last: it returns or throws the result, or always leaves after it. */
function leavesLoop(view: TextView, work: Work, loop: LoopScope): boolean {
    const bare = view.structure, pairs = bracketsOf(view);
    if ((loop.keyword ? /\b(?:return|throw)\b[^;}]*$/ : /\bthrow\b[^;}]*$/).test(lead(view, work))) return true;
    const limit = Math.min(loop.to, work.to + MAX_REST);
    const next = /[([{]|\b(?:break|continue|return|throw)\b/g;
    next.lastIndex = work.to;
    for (let m = next.exec(bare); m && m.index < limit; m = next.exec(bare)) {
        const word = m[0];
        if (word.length === 1) { // a nested block or call: whether it runs is not known
            const close = pairs[m.index]!;
            if (close < 0) return false;
            next.lastIndex = close + 1;
            continue;
        }
        if (!isUnconditional(bare, pairs, m.index)) continue;
        if (word === 'break') {
            const end = switchEnd(bare, pairs, m.index, limit);
            if (end >= 0) { next.lastIndex = end + 1; continue; }
        }
        return word === 'throw' || (loop.keyword && word !== 'continue');
    }
    return false;
}

/** Whether the work is done once for the whole loop (or once per key), however often it turns. */
export const runsOnce = (view: TextView, work: Work, loop: LoopScope): boolean => isMemoised(view, work, loop) || leavesLoop(view, work, loop);
