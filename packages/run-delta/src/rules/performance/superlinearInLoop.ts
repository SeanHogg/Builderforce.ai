/**
 * rules/performance/superlinearInLoop.ts — `superlinear-in-loop` (performance, info; C6.1): superlinear work a
 * changed non-test JS/TS file repeats inside a loop, beyond the scans and same-collection loops
 * `nested-iteration` reports. {@link PATTERNS} is the DATA table, one row per shape:
 *
 *  - `sort`: `.sort()` / `.toSorted()` of a collection the loop does not change (sort once, before the loop);
 *  - `copy`: an accumulator grown by copying it (`acc = [...acc, x]`, `[x, ...acc]`, `{ ...acc, [k]: v }`,
 *    `Object.assign({}, acc, …)`, `acc.concat(x)`);
 *  - `drain`: a queue the loop both fills and empties from its front (`.shift()`, `.splice(0, 1)`), which moves
 *    every element left;
 *  - `prepend`: a list built with `.unshift(x)`, which moves every element right;
 *  - `rebuild`: a lookup `Map` / `Set` built again per element from the same collection.
 *
 * Precision over recall. Not reported: an expression naming the loop's element or anything bound in its body, a
 * collection of constant size, a call whose result is unknown, a string's `.concat`, a sliding window, a
 * fixed-shape record copy, a set copied to be changed, work done once (memoised, or followed by leaving the
 * loop), work in a nested function, and generated files.
 *
 * Heuristic: text-level, no types; WS4 tree-sitter body facts replace it.
 */

import { isInSkippedDir } from '@builderforce/code/walk';
import type { DeltaRule } from '../../contract.js';
import { bracketsOf, type BracketPairs } from '../support/brackets.js';
import { escapeRegex, isJsPath, isTestPath, squash, type TextView } from '../support/files.js';
import { innermostEnclosing, isControlHead, receiverStart, receiverText } from '../support/iteration.js';
import { declarationAt, freeNames, freeUses, initializerOf, isConstantSize, isKnownSource, loopScopes, namesOf, within, type LoopScope } from '../support/loopScope.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { startsStatement, topLevelArgs } from '../support/statements.js';

/** Longest expression a pattern reads; a longer one is not reported (bounds the work per match). */
const MAX_EXPR = 600;
/** How far before and after an occurrence its surroundings are read. */
const NEARBY = 160;
const MAX_REST = 1000;

/** One occurrence of a pattern: its span `[offset, to)`, and the collection expression it works on. */
interface Site {
    offset: number;
    to: number;
    collection: string;
    /** Where its identity ends when not at `to`: editing a call's arguments does not make the call new. */
    named?: number;
    /** An object copy's other entries, each as it would stand in a literal (`[k]: v`, `...more`). */
    added?: string[];
}

interface Pattern {
    key: 'sort' | 'copy' | 'drain' | 'prepend' | 'rebuild';
    re: RegExp;
    read(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined;
    /** Whether the occurrence is this pattern's repeated work in `loop`, its innermost enclosing one. */
    repeats(view: TextView, site: Site, loop: LoopScope): boolean;
}

// ── reading ──────────────────────────────────────────────────────────────────────────────────────────────

/** The bracket closing the one at `open`, within {@link MAX_EXPR}; -1 when there is none. */
const closeOf = (pairs: BracketPairs, open: number): number => (pairs[open]! - open < MAX_EXPR ? pairs[open]! : -1);

/** A method call matched from its `.` to its opening paren: the receiver is the collection. */
function readCall(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    // A keyword before a bracket (`of [...xs].sort()`, `return [...xs].sort()`) reads as its callee: it is not part of the receiver.
    const start = receiverStart(bare, pairs, m.index);
    const offset = start + (/^(?:of|in|return|await|yield|case)\b\s*/.exec(bare.slice(start, start + 40))?.[0].length ?? 0);
    const open = m.index + m[0].indexOf('('), close = closeOf(pairs, open);
    if (close < 0 || offset >= m.index || m.index - offset > MAX_EXPR) return undefined;
    return { offset, to: close + 1, named: open, collection: receiverText(bare, offset, m.index) };
}

/** A sort with a comparator or none; `table.sort('name')` and `cursor.sort({ at: -1 })` are not `Array.prototype.sort`. */
const readSort = (bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined =>
    (/^\s*['"`{]/.test(bare.slice(m.index + m[0].length, m.index + m[0].length + 40)) ? undefined : readCall(bare, pairs, m));

/** A call judged by its receiver alone: what it is given is the element, which differs every turn. */
function readReceiver(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const site = readCall(bare, pairs, m);
    return site && { ...site, to: site.named! };
}

/** An array literal opening with a spread: the spread operand is the collection. */
function readSpread(_bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const close = closeOf(pairs, m.index);
    return close < 0 ? undefined : { offset: m.index, to: close + 1, collection: m[1]! };
}

/** An array literal ending with a spread (`[x, ...acc]`), matched up to its `]`. */
function readLastSpread(_bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const close = m.index + m[0].length - 1, open = pairs[close]!;
    return open < 0 || close - open > MAX_EXPR ? undefined : { offset: open, to: close + 1, collection: m[1]! };
}

/** An object literal opening with a spread, with the entries that follow it. */
function readObjectSpread(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const site = readSpread(bare, pairs, m);
    return site && { ...site, added: topLevelArgs(bare, site.offset, site.to - 1).slice(1).map(([from, to]) => bare.slice(from, to)) };
}

/** `Object.assign({}, acc, …)`: the same copy, its later arguments read as the entries of a literal. */
function readAssign(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const open = m.index + m[0].indexOf('('), close = closeOf(pairs, open);
    if (close < 0) return undefined;
    const [, copied, ...more] = topLevelArgs(bare, open, close).map(([from, to]) => bare.slice(from, to).trim());
    if (!copied || !/^[\w$.]+$/.test(copied)) return undefined;
    return { offset: m.index, to: close + 1, collection: copied, added: more.map((arg) => (arg.startsWith('{') ? arg.slice(1) : `...${arg}`)) };
}

/** `new Map(…)` / `new Set<T>(…)` over an argument: the argument is the collection. */
function readConstruction(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const at = m.index + m[0].length;
    const head = /^\s*(?:<[^()]*>\s*)?\(/.exec(bare.slice(at, at + 200));
    if (!head) return undefined;
    const open = at + head[0].length - 1, close = closeOf(pairs, open);
    const arg = close < 0 ? undefined : topLevelArgs(bare, open, close)[0];
    return arg && { offset: m.index, to: close + 1, collection: squash(bare.slice(arg[0], arg[1])) };
}

// ── deciding: is it the same collection every time ───────────────────────────────────────────────────────

/** The text just before a site. */
const lead = (view: TextView, site: Site, length = NEARBY): string => view.structure.slice(Math.max(0, site.offset - length), site.offset);

/** Whether `name`, read at `at`, is bound inside the loop (or cannot be told), outside the site itself. */
function isBoundInLoop(view: TextView, name: string, at: number, site: Site, loop: LoopScope): boolean {
    const declaration = declarationAt(view, name, at);
    if (!declaration) return declaration === null;
    if (declaration.from >= site.offset && declaration.to <= site.to) return false;
    return declaration.offset >= loop.from && declaration.offset < loop.to;
}

/** `state.rows.items` → `state`, `state.rows`, `state.rows.items`: giving any of them a new value changes what is read. */
const prefixes = (path: string): string[] => path.split('.').map((_, k, parts) => parts.slice(0, k + 1).join('.'));

/** Whether the work would be the same outside the loop: nothing it reads is bound or assigned by the loop, nor (unless `mayChange`) changed in place. */
function isLoopInvariant(view: TextView, site: Site, loop: LoopScope, mayChange: boolean): boolean {
    const { assigned, changed } = namesOf(view);
    const expr = view.structure.slice(site.offset, site.to);
    return ![...freeUses(expr)].some(([name, at]) => isBoundInLoop(view, name, site.offset + at, site, loop)
        || prefixes(/^[\w$.]+/.exec(expr.slice(at, at + NEARBY))![0]).some((path) =>
            (mayChange ? [assigned] : [assigned, changed]).some((index) => within(index, path, loop.from, site.offset) || within(index, path, site.to, loop.to))));
}

/** A growable collection from outside the loop. */
const isOuterCollection = (view: TextView, site: Site, loop: LoopScope, mayChange = false): boolean =>
    isKnownSource(site.collection) && isLoopInvariant(view, site, loop, mayChange) && !isConstantSize(view, site.collection, site.offset);

// ── deciding: an accumulator grown by copying ────────────────────────────────────────────────────────────

/** `name = <site>`: the assignment that puts the grown copy back. */
function isAssignedBack(view: TextView, site: Site): boolean {
    let head = lead(view, site, 200).trimEnd();
    if (!head.endsWith('=')) return false;
    head = head.slice(0, -1).trimEnd();
    return head.endsWith(site.collection) && !/[\w$.]/.test(head.charAt(head.length - site.collection.length - 1));
}

const rootOf = (path: string): string => path.split('.', 1)[0]!;
const isReduced = (site: Site, loop: LoopScope): boolean => loop.kind === 'reduce' && loop.bindings[0] === site.collection;

/** The copied value is what the loop accumulates into: assigned back to an outer name, or the `reduce` accumulator. */
function growsAccumulator(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\)?\s*\.\s*(?:slice|splice)\b/.test(view.structure.slice(site.to, site.to + 40))) return false;
    return isReduced(site, loop) || (isAssignedBack(view, site) && !isBoundInLoop(view, rootOf(site.collection), site.offset, site, loop));
}

/** The end of a `reduce` call: its initial value. */
const initialValue = (view: TextView, site: Site, loop: LoopScope): string => view.structure.slice(Math.max(site.to, loop.to - NEARBY), loop.to);

/**
 * An object grows by a computed key, or (a `reduce` that starts from `{}`) by a second whole object. A record that
 * starts with its fields keeps its shape, and so does one that spreads a choice between literals.
 */
function addsKeys(view: TextView, site: Site, loop: LoopScope): boolean {
    const added = site.added ?? [];
    if (added.some((entry) => /^\s*\[/.test(entry))) return true;
    return isReduced(site, loop) && added.some((entry) => /^\s*\.\.\.\s*[^\s(]/.test(entry))
        && /,\s*\{\s*\}\s*(?:(?:as|satisfies)\b[^{}()]*)?,?\s*$/.test(initialValue(view, site, loop));
}

/** Strings have `.concat` too, so its accumulator must start as an array: in its declaration, or as `reduce`'s initial value. */
function startsAsArray(view: TextView, site: Site, loop: LoopScope): boolean {
    const declaration = declarationAt(view, rootOf(site.collection), site.offset);
    const start = isReduced(site, loop) ? initialValue(view, site, loop) : declaration ? initializerOf(view, declaration) ?? '' : '';
    return /\[|\bArray\b/.test(start);
}

// ── deciding: a queue, a window, a lookup ────────────────────────────────────────────────────────────────

/** The loop fills what it empties, so the queue can grow with the input: arguments, path parts and a caller's list only shrink. */
const isFilledInLoop = (view: TextView, site: Site, loop: LoopScope): boolean =>
    within(namesOf(view).changed, site.collection, loop.from, loop.to, ['push', 'unshift']);

/** A window drops what is too many (`xs.length > LIMIT`) or too old (`if (xs[0].at < start)`): it stays as small as its limit. */
function isWindow(view: TextView, site: Site, loop: LoopScope): boolean {
    const before = lead(view, site);
    // `for (…; … && xs.length < LIMIT; …)` stops at the limit instead.
    const header = view.structure.slice(Math.max(0, loop.from - NEARBY), Math.min(site.offset, loop.from + NEARBY));
    if (new RegExp(`(?<![\\w$.])${escapeRegex(site.collection)}\\.length\\s*<`).test(header)) return true;
    const length = `${site.collection}.length`, sized = before.lastIndexOf(length);
    const limit = sized < 0 ? null : /^\s*(>=?|===?)\s*([\w$.]+)/.exec(before.slice(sized + length.length));
    if (limit && limit[2] !== '0' && !(limit[1] === '>=' && limit[2] === '1')) return true;
    const front = before.lastIndexOf(`${site.collection}[0]`);
    return front >= 0 && /\b(?:if|while)\s*\([^;{}]*$/.test(before.slice(0, front));
}

/** The built collection only answers lookups: queried on the spot, or held in a name the loop queries and never changes. */
function isLookup(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\.\s*(?:has|get)\s*\(/.test(view.structure.slice(site.to, site.to + 40))) return true;
    const name = /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]*)?=\s*$/.exec(lead(view, site))?.[1];
    if (!name) return false;
    const { queried, changed } = namesOf(view);
    return within(queried, name, site.to, loop.to) && !within(changed, name, site.to, loop.to);
}

// ── deciding: does it run once ───────────────────────────────────────────────────────────────────────────

/** `sorted ??= …`, `sorted = sorted ?? …`, or `if (!sorted) sorted = …`: only the first turn does the work. */
function isMemoised(view: TextView, site: Site): boolean {
    const before = lead(view, site);
    if (/(?:\?\?|\|\|)=\s*$/.test(before)) return true;
    const [, name, again] = /(?<![\w$.])([\w$.]+)\s*=\s*(?:([\w$.]+)\s*(?:\?\?|\|\|)\s*)?$/.exec(before) ?? [];
    if (!name) return false;
    return again === name || [...before.matchAll(/\bif\s*\(\s*(!?)\s*([\w$.]+)\s*(={2,3}\s*(?:undefined|null)\b)?/g)]
        .some((guard) => guard[2] === name && (guard[1] === '!' || guard[3] !== undefined));
}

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
function leavesLoop(view: TextView, site: Site, loop: LoopScope): boolean {
    const bare = view.structure, pairs = bracketsOf(view);
    if ((loop.keyword ? /\b(?:return|throw)\b[^;}]*$/ : /\bthrow\b[^;}]*$/).test(lead(view, site))) return true;
    const limit = Math.min(loop.to, site.to + MAX_REST);
    const next = /[([{]|\b(?:break|continue|return|throw)\b/g;
    next.lastIndex = site.to;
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

// ── the table ────────────────────────────────────────────────────────────────────────────────────────────

const PATTERNS: readonly Pattern[] = [
    {
        key: 'sort', re: /\.\s*(?:sort|toSorted)\s*\(/g, read: readSort,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop),
    },
    { key: 'copy', re: /\[\s*\.\.\.\s*([A-Za-z_$][\w$.]*)\s*,/g, read: readSpread, repeats: growsAccumulator },
    { key: 'copy', re: /,\s*\.\.\.\s*([A-Za-z_$][\w$.]*)\s*\]/g, read: readLastSpread, repeats: growsAccumulator },
    {
        key: 'copy', re: /\{\s*\.\.\.\s*([A-Za-z_$][\w$.]*)\s*,/g, read: readObjectSpread,
        repeats: (view, site, loop) => growsAccumulator(view, site, loop) && addsKeys(view, site, loop),
    },
    {
        key: 'copy', re: /(?<![\w$.])Object\s*\.\s*assign\s*\(\s*\{\s*\}\s*,/g, read: readAssign,
        repeats: (view, site, loop) => growsAccumulator(view, site, loop) && addsKeys(view, site, loop),
    },
    {
        key: 'copy', re: /\.\s*concat\s*\(/g, read: readCall,
        repeats: (view, site, loop) => growsAccumulator(view, site, loop) && startsAsArray(view, site, loop),
    },
    {
        key: 'drain', re: /\.\s*(?:shift\s*\(\s*\)|splice\s*\(\s*0\s*,\s*1\s*\))/g, read: readCall,
        repeats: (view, site, loop) => isFilledInLoop(view, site, loop) && isOuterCollection(view, site, loop, true) && !isWindow(view, site, loop),
    },
    {
        // A list also cut in the loop is a window kept to a size.
        key: 'prepend', re: /\.\s*unshift\s*\(/g, read: readReceiver,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop, true) && !isWindow(view, site, loop)
            && !within(namesOf(view).changed, site.collection, loop.from, loop.to, ['pop', 'shift', 'splice']),
    },
    {
        key: 'rebuild', re: /(?<![\w$.])new\s+(?:Map|Set)\b/g, read: readConstruction,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop) && isLookup(view, site, loop),
    },
];

function hitsOf(view: TextView): Hit[] {
    const bare = view.structure, pairs = bracketsOf(view);
    const found: Array<Site & { pattern: Pattern }> = [];
    for (const pattern of PATTERNS) {
        for (const m of bare.matchAll(pattern.re)) {
            const site = pattern.read(bare, pairs, m);
            if (site) found.push({ ...site, pattern });
        }
    }
    if (found.length === 0) return [];
    const hits: Hit[] = [];
    for (const [site, loop] of innermostEnclosing(found, loopScopes(view))) {
        const { key, repeats } = site.pattern;
        if (loop.kind === 'function' || !repeats(view, site, loop) || isMemoised(view, site) || leavesLoop(view, site, loop)) continue;
        hits.push({
            offset: site.offset, length: (site.named ?? site.to) - site.offset,
            key: `${loop.kind}>${key}:${freeNames(site.collection)[0] ?? ''}`,
            params: { loop: loop.kind, call: key, collection: site.collection },
        });
    }
    return hits;
}

/** Build output and generated modules: nobody edits the loop there. */
const isGenerated = (path: string): boolean => isInSkippedDir(path) || /\.(?:generated|gen|min|bundle)\.[cm]?[jt]sx?$/.test(path);

export const superlinearInLoop: DeltaRule = {
    id: 'superlinear-in-loop',
    version: 1,
    dimension: 'performance',
    reads: ['content'],
    derive(input) {
        return stateSides(superlinearInLoop, { files: (p) => isJsPath(p) && !isTestPath(p) && !isGenerated(p), hits: hitsOf, severity: 'info' }, input);
    },
};
