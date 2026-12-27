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
 * loop), work in a nested function, and generated files. A `sort`, `prepend` or `rebuild` in a `while`, `do` or
 * counting loop is left out on purpose: how often such a loop turns is not known from its text (a retry, a fixed
 * point), so nothing says that the work repeats per element.
 *
 * Heuristic: text-level, no types; WS4 tree-sitter body facts replace it.
 */

import { isInSkippedDir } from '@builderforce/code/walk';
import type { DeltaRule } from '../../contract.js';
import { isArrayPath, isArrayValue } from '../support/arrayOrigin.js';
import { bracketsOf, type BracketPairs } from '../support/brackets.js';
import { declarationAt, freeNames, freeUses, namesOf, PATH, pathOf, within } from '../support/declarations.js';
import { isJsPath, isTestPath, squash, type TextView } from '../support/files.js';
import { innermostEnclosing, receiverStart, receiverText } from '../support/iteration.js';
import { isConstantSize, isKnownSource, loopScopes, type LoopScope } from '../support/loopScope.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { topLevelArgs } from '../support/statements.js';
import { guardsOf, lead, NEARBY, runsOnce } from './runsOnce.js';

/** Longest expression a pattern reads; a longer one is not reported (bounds the work per match). */
const MAX_EXPR = 600;
const WHOLE_PATH = new RegExp(`^${PATH}$`);

/** One occurrence of a pattern: its span `[offset, to)`, and the collection expression it works on. */
interface Site {
    offset: number;
    to: number;
    collection: string;
    /** Where its identity ends when not at `to`: editing a call's arguments does not make the call new. */
    named?: number;
    /** An object copy's other entries, as they stand in a literal (`[k]: v`, `...more`). */
    added?: Array<readonly [from: number, to: number]>;
    /** Whether other whole objects are copied in with it. */
    merges?: boolean;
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
    if (!site) return undefined;
    const added = topLevelArgs(bare, site.offset, site.to - 1).slice(1);
    return { ...site, added, merges: added.some(([from, to]) => /^\s*\.\.\.\s*[^\s(]/.test(bare.slice(from, to))) };
}

/** `Object.assign({}, acc, …)`: the same copy, its later arguments read as the entries of a literal. */
function readAssign(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const open = m.index + m[0].indexOf('('), close = closeOf(pairs, open);
    if (close < 0) return undefined;
    const [, copied, ...more] = topLevelArgs(bare, open, close);
    const collection = copied ? bare.slice(copied[0], copied[1]).trim() : '';
    if (!WHOLE_PATH.test(collection)) return undefined;
    const literals = more.map(([from, to]) => from + /^\s*/.exec(bare.slice(from, to))![0].length).filter((at) => bare[at] === '{');
    return {
        offset: m.index, to: close + 1, collection, merges: literals.length < more.length,
        added: literals.flatMap((at) => (pairs[at]! < 0 ? [] : topLevelArgs(bare, at, pairs[at]!))),
    };
}

/** `new Map(…)` / `new Set<T>(…)` over an argument: the argument is the collection. */
function readConstruction(bare: string, pairs: BracketPairs, m: RegExpExecArray): Site | undefined {
    const at = m.index + m[0].length;
    const head = /^\s*(?:<(?:[^()]|\([^()]*\))*>\s*)?\(/.exec(bare.slice(at, at + 200));
    if (!head) return undefined;
    const open = at + head[0].length - 1, close = closeOf(pairs, open);
    const arg = close < 0 ? undefined : topLevelArgs(bare, open, close)[0];
    return arg && { offset: m.index, to: close + 1, collection: squash(bare.slice(arg[0], arg[1])) };
}

// ── deciding: is it the same collection every time ───────────────────────────────────────────────────────

/** Whether `name`, read at `at`, is bound inside the loop (or cannot be told), outside the site itself. */
function isBoundInLoop(view: TextView, name: string, at: number, site: Site, loop: LoopScope): boolean {
    const declaration = declarationAt(view, name, at);
    if (!declaration) return declaration === null;
    if (declaration.from >= site.offset && declaration.to <= site.to) return false;
    return declaration.offset >= loop.from && declaration.offset < loop.to;
}

/** `state.rows.items` → `state`, `state.rows`, `state.rows.items`: giving any of them a new value changes what is read. */
const prefixes = (path: string): string[] => path.split('.').map((_, k, parts) => parts.slice(0, k + 1).join('.'));

const PATH_AT = new RegExp(PATH, 'y');

/** Whether the text `[from, to)` of a site reads anything the loop binds or assigns, or (unless `mayChange`) changes in place. */
function readsLoop(view: TextView, from: number, to: number, site: Site, loop: LoopScope, mayChange: boolean): boolean {
    const { assigned, changed } = namesOf(view);
    const expr = view.structure.slice(from, to), indexes = mayChange ? [assigned] : [assigned, changed];
    for (const [name, at] of freeUses(expr)) {
        if (isBoundInLoop(view, name, from + at, site, loop)) return true;
        PATH_AT.lastIndex = at;
        const paths = prefixes(pathOf(PATH_AT.exec(expr)![0]));
        if (paths.some((path) => indexes.some((index) => within(index, path, loop.from, site.offset) || within(index, path, site.to, loop.to)))) return true;
    }
    return false;
}

/** A growable collection from outside the loop. */
const isOuterCollection = (view: TextView, site: Site, loop: LoopScope, mayChange = false): boolean =>
    isKnownSource(site.collection) && !readsLoop(view, site.offset, site.to, site, loop, mayChange) && !isConstantSize(view, site.collection, site.offset);

// ── deciding: an accumulator grown by copying ────────────────────────────────────────────────────────────

/** `name = <site>`: the assignment that puts the grown copy back. */
function isAssignedBack(view: TextView, site: Site): boolean {
    const head = lead(view, site).trimEnd();
    if (!head.endsWith('=')) return false;
    let from = head.length - 1;
    while (from > 0 && /[\w$.?!#\s]/.test(head[from - 1]!)) from--;
    const name = pathOf(head.slice(from, -1)), path = pathOf(site.collection);
    return name === path || (name.endsWith(path) && /[\s;]$/.test(head.slice(from, -1).trimEnd().slice(0, -path.length)));
}

const rootOf = (path: string): string => path.split('.', 1)[0]!;
const isReduced = (site: Site, loop: LoopScope): boolean => loop.kind.startsWith('reduce') && loop.bindings[0] === site.collection;

/** The copied value is what the loop accumulates into: assigned back to an outer name, or the `reduce` accumulator. */
function growsAccumulator(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\)?\s*\.\s*(?:slice|splice)\b/.test(view.structure.slice(site.to, site.to + 40))) return false;
    return isReduced(site, loop) || (isAssignedBack(view, site) && !isBoundInLoop(view, rootOf(site.collection), site.offset, site, loop)
        && !isLimitedByHeader(view, site, loop));
}

/** The last argument of a `reduce` call, its initial value; `''` when it is longer than {@link MAX_EXPR}. */
function initialValue(view: TextView, loop: LoopScope): string {
    const bare = view.structure, pairs = bracketsOf(view);
    let end = loop.to;
    while (end > loop.from && /[\s,]/.test(bare[end - 1]!)) end--;
    for (let i = end - 1, angles = 0; i >= Math.max(loop.from, end - MAX_EXPR); i--) {
        const ch = bare[i]!;
        if (pairs[i]! >= 0 && pairs[i]! < i) i = pairs[i]!;
        else if (ch === '>' && bare[i - 1] !== '=') angles++; // the commas of `{} as Record<string, X>` separate no arguments
        else if (ch === '<' && angles > 0) angles--;
        else if (ch === ',' && angles === 0) return bare.slice(i + 1, end);
    }
    return '';
}

/**
 * An object grows by a computed key that differs per turn, or (a `reduce` that starts from `{}`) by a second whole
 * object. A record that starts with its fields keeps its shape, and so does one that spreads a choice between literals.
 */
function addsKeys(view: TextView, site: Site, loop: LoopScope): boolean {
    const bare = view.structure, pairs = bracketsOf(view);
    for (const [from, to] of site.added ?? []) {
        const open = from + /^\s*/.exec(bare.slice(from, to))![0].length, close = pairs[open]!;
        if (bare[open] !== '[' || close < 0) continue;
        // A call or a template may give another key each time; a constant or an outer name is the same key.
        if (/[(`]/.test(bare.slice(open, close)) || readsLoop(view, open + 1, close, site, loop, true)) return true;
    }
    return isReduced(site, loop) && !!site.merges && /^\s*\{\s*\}\s*(?:(?:as|satisfies)\b[^{}()]*)?$/.test(initialValue(view, loop));
}

/** Strings have `.concat` too, so its accumulator must be known as an array: by what the file gives it, or by `reduce`'s initial value. */
const startsAsArray = (view: TextView, site: Site, loop: LoopScope): boolean =>
    (isReduced(site, loop) && isArrayValue(initialValue(view, loop))) || isArrayPath(view, site.collection, site.offset);

// ── deciding: a queue, a window, a lookup ────────────────────────────────────────────────────────────────

/** The loop fills what it empties, so the queue can grow with the input: arguments, path parts and a caller's list only shrink. */
const isFilledInLoop = (view: TextView, site: Site, loop: LoopScope): boolean =>
    within(namesOf(view).changed, pathOf(site.collection), loop.from, loop.to, ['push', 'unshift']);

/** `for (…; … && xs.length < LIMIT; …)`, `while (xs.length < n)`: the loop stops when the collection reaches a size. */
function isLimitedByHeader(view: TextView, site: Site, loop: LoopScope): boolean {
    const header = view.structure.slice(Math.max(0, loop.from - NEARBY), Math.min(site.offset, loop.from + NEARBY));
    const path = pathOf(site.collection);
    return header.includes('<') && [...header.matchAll(SIZE_BELOW)].some((m) => pathOf(m[1]!) === `${path}.length`);
}

/**
 * A window drops what is too many (`xs.length > LIMIT`), too old (`if (xs[0].at < start)`) or over some other limit
 * (`if (sum > cap)`): it stays as small as its limit.
 */
function isWindow(view: TextView, site: Site, loop: LoopScope): boolean {
    if (isLimitedByHeader(view, site, loop)) return true;
    const guard = guardsOf(view, site, loop).pop();
    if (guard && LIMIT.test(guard.condition.replace(NOT_EMPTY, ''))) return true;
    const before = lead(view, site);
    const length = `${site.collection}.length`, sized = before.lastIndexOf(length);
    const limit = sized < 0 ? null : /^\s*(>=?|===?)\s*([\w$.]+)/.exec(before.slice(sized + length.length));
    if (limit && limit[2] !== '0' && !(limit[1] === '>=' && limit[2] === '1')) return true;
    const front = before.lastIndexOf(`${site.collection}[0]`);
    return front >= 0 && /\b(?:if|while)\s*\([^;{}]*$/.test(before.slice(0, front));
}

const SIZE_BELOW = new RegExp(`(?<![\\w$.])(${PATH})\\s*(?=<)`, 'g');
/** A comparison of two amounts. */
const LIMIT = /[\w$)\]]\s*[<>]=?\s*[\w$(+-]/;
/** `queue.length > 0`: that something is left limits nothing. */
const NOT_EMPTY = /\.\s*(?:length|size)\s*(?:>\s*0|>=\s*1)\b/g;

/** The built collection only answers lookups: queried on the spot, or held in a name the loop queries and never changes. */
function isLookup(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\.\s*(?:has|get)\s*\(/.test(view.structure.slice(site.to, site.to + 40))) return true;
    const name = /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]*)?=\s*$/.exec(lead(view, site))?.[1];
    if (!name) return false;
    const { queried, changed } = namesOf(view);
    return within(queried, name, site.to, loop.to) && !within(changed, name, site.to, loop.to);
}

// ── the table ────────────────────────────────────────────────────────────────────────────────────────────

const PATTERNS: readonly Pattern[] = [
    {
        key: 'sort', re: /\.\s*(?:sort|toSorted)\s*\(/g, read: readSort,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop),
    },
    { key: 'copy', re: new RegExp(`\\[\\s*\\.\\.\\.\\s*(${PATH})\\s*,`, 'g'), read: readSpread, repeats: growsAccumulator },
    { key: 'copy', re: new RegExp(`,\\s*\\.\\.\\.\\s*(${PATH})\\s*\\]`, 'g'), read: readLastSpread, repeats: growsAccumulator },
    {
        key: 'copy', re: new RegExp(`\\{\\s*\\.\\.\\.\\s*(${PATH})\\s*,`, 'g'), read: readObjectSpread,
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
            && !within(namesOf(view).changed, pathOf(site.collection), loop.from, loop.to, ['pop', 'shift', 'splice', 'length']),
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
        if (loop.kind === 'function' || !repeats(view, site, loop) || runsOnce(view, site, loop)) continue;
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
