/**
 * rules/performance/superlinearInLoop.ts — `superlinear-in-loop` (performance, warn; C6.1): superlinear work a
 * changed non-test JS/TS file repeats inside a loop, beyond the scans and same-collection loops
 * `nested-iteration` reports. {@link PATTERNS} is the DATA table, one row per shape:
 *
 *  - `sort`: `.sort()` / `.toSorted()` of a collection the loop does not change (sort once, before the loop);
 *  - `copy`: an accumulator grown by copying it (`acc = [...acc, x]`, `{ ...acc, [k]: v }`, `acc.concat(x)`);
 *  - `drain`: an array emptied from its front (`.shift()`, `.splice(0, 1)`), which moves every element left;
 *  - `rebuild`: a lookup `Map` / `Set` built again per element from the same collection.
 *
 * Precision over recall. Not reported: an expression naming the loop's element or anything bound in its body, a
 * collection of constant size, a call whose result is unknown, a string's `.concat`, a sliding window, a
 * fixed-shape record copy, a set copied to be changed, work that leaves the loop (`return` / `break`), and work
 * in a nested function.
 *
 * Heuristic: text-level, no types; WS4 tree-sitter body facts replace it.
 */

import type { DeltaRule } from '../../contract.js';
import { isJsPath, isTestPath, matchClose, squash, type TextView } from '../support/files.js';
import { innermostEnclosing, receiverStart } from '../support/iteration.js';
import { freeNames, isConstantSize, loopScopes, namesOf, within, type LoopScope } from '../support/loopScope.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { declarationsOf, topLevelArgs } from '../support/statements.js';

/** Longest expression a pattern reads; a longer one is not reported (bounds the work per match). */
const MAX_EXPR = 600;

/** One occurrence of a pattern: its span `[offset, to)`, and the collection expression it works on. */
interface Site {
    offset: number;
    to: number;
    collection: string;
}

interface Pattern {
    key: 'sort' | 'copy' | 'drain' | 'rebuild';
    re: RegExp;
    read(bare: string, m: RegExpExecArray): Site | undefined;
    /** Whether the occurrence is this pattern's repeated work in `loop`, its innermost enclosing one. */
    repeats(view: TextView, site: Site, loop: LoopScope): boolean;
}

// ── reading ──────────────────────────────────────────────────────────────────────────────────────────────

/** The bracket closing the one at `open`, within {@link MAX_EXPR}; -1 when there is none. */
function closeOf(bare: string, open: number): number {
    const close = matchClose(bare.slice(open, open + MAX_EXPR), 0);
    return close < 0 ? -1 : open + close;
}

/** A method call matched from its `.` to its opening paren: the receiver is the collection. */
function readCall(bare: string, m: RegExpExecArray): Site | undefined {
    // A keyword before a bracket (`of [...xs].sort()`, `return [...xs].sort()`) reads as its callee: it is not part of the receiver.
    const start = receiverStart(bare, m.index);
    const offset = start + (/^(?:of|in|return|await|yield|case)\b\s*/.exec(bare.slice(start, start + 40))?.[0].length ?? 0);
    const close = closeOf(bare, m.index + m[0].indexOf('('));
    if (close < 0 || offset >= m.index || m.index - offset > MAX_EXPR) return undefined;
    return { offset, to: close + 1, collection: squash(bare.slice(offset, m.index)) };
}

/** A literal opening with a spread: the spread operand is the collection. */
function readSpread(bare: string, m: RegExpExecArray): Site | undefined {
    const close = closeOf(bare, m.index);
    return close < 0 ? undefined : { offset: m.index, to: close + 1, collection: m[1]! };
}

/** `new Map(…)` / `new Set<T>(…)` over an argument: the argument is the collection. */
function readConstruction(bare: string, m: RegExpExecArray): Site | undefined {
    const at = m.index + m[0].length;
    const head = /^\s*(?:<[^()]*>\s*)?\(/.exec(bare.slice(at, at + 200));
    if (!head) return undefined;
    const open = at + head[0].length - 1, close = closeOf(bare, open);
    const arg = close < 0 ? undefined : topLevelArgs(bare, open, close)[0];
    return arg && { offset: m.index, to: close + 1, collection: squash(bare.slice(arg[0], arg[1])) };
}

// ── deciding ─────────────────────────────────────────────────────────────────────────────────────────────

/** Calls that give back the elements they were handed; any other call's result is unknown. */
const PASS_THROUGH: ReadonlySet<string> = new Set(['Map', 'Set', 'from', 'keys', 'values', 'entries', 'slice', 'map', 'concat', 'flat', 'reverse']);

const isKnownSource = (collection: string): boolean =>
    [...collection.split('=>', 1)[0]!.matchAll(/([\w$]+)\s*\(/g)].every((m) => PASS_THROUGH.has(m[1]!));

/** Whether the work would be the same outside the loop: nothing it reads is bound or assigned by the loop. */
function isLoopInvariant(view: TextView, site: Site, loop: LoopScope): boolean {
    const { declared, assigned } = namesOf(view);
    return !freeNames(view.bare.slice(site.offset, site.to)).some((name) => loop.bindings.includes(name)
        || [declared, assigned].some((index) => within(index, name, loop.from, site.offset) || within(index, name, site.to, loop.to)));
}

/** A growable collection from outside the loop. */
function isOuterCollection(view: TextView, site: Site, loop: LoopScope): boolean {
    const { declared } = namesOf(view);
    return isKnownSource(site.collection) && isLoopInvariant(view, site, loop)
        && !isConstantSize(view, site.collection, (name) => within(declared, name, site.offset, site.to));
}

/** `name = <site>`: the assignment that puts the grown copy back. */
function isAssignedBack(bare: string, site: Site): boolean {
    let head = bare.slice(Math.max(0, site.offset - 200), site.offset).trimEnd();
    if (!head.endsWith('=')) return false;
    head = head.slice(0, -1).trimEnd();
    return head.endsWith(site.collection) && !/[\w$.]/.test(head.charAt(head.length - site.collection.length - 1));
}

const rootOf = (path: string): string => path.split('.', 1)[0]!;
const isReduced = (site: Site, loop: LoopScope): boolean => loop.kind === 'reduce' && loop.bindings[0] === site.collection;

/** The copied value is what the loop accumulates into: assigned back to an outer name, or the `reduce` accumulator. */
function growsAccumulator(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\)?\s*\.\s*(?:slice|splice)\b/.test(view.bare.slice(site.to, site.to + 40))) return false;
    if (isReduced(site, loop)) return true;
    const root = rootOf(site.collection);
    return isAssignedBack(view.bare, site) && !loop.bindings.includes(root) && !within(namesOf(view).declared, root, loop.from, loop.to);
}

/** An object grows by a computed key, or (as a `reduce` accumulator) a second spread; a fixed-shape record merge does not. */
function addsKeys(view: TextView, site: Site, loop: LoopScope): boolean {
    const [, ...added] = topLevelArgs(view.bare, site.offset, site.to - 1);
    const grows = isReduced(site, loop) ? /^\s*(?:\[|\.\.\.)/ : /^\s*\[/;
    return added.some(([from, to]) => grows.test(view.bare.slice(from, to)));
}

/** Strings have `.concat` too, so its accumulator must start as an array: in its declaration, or as `reduce`'s initial value. */
function startsAsArray(view: TextView, site: Site, loop: LoopScope): boolean {
    const declaration = declarationsOf(view).get(rootOf(site.collection));
    const start = isReduced(site, loop) ? view.bare.slice(Math.max(site.to, loop.to - 80), loop.to)
        : declaration ? view.bare.slice(declaration[0], Math.min(declaration[1], declaration[0] + MAX_EXPR)) : '';
    return /\[|\bArray\b/.test(start);
}

/** `xs.length > LIMIT` just before the call: a sliding window drops one element, it does not drain. */
function isSlidingWindow(bare: string, site: Site): boolean {
    const before = bare.slice(Math.max(0, site.offset - 160), site.offset);
    const length = `${site.collection}.length`;
    const at = before.lastIndexOf(length);
    return at >= 0 && /^\s*(?:[<>]=?|[!=]==?)\s*(?!0\b)\S/.test(before.slice(at + length.length));
}

/** The built collection only answers lookups: queried on the spot, or held in a name the loop queries and never changes. */
function isLookup(view: TextView, site: Site, loop: LoopScope): boolean {
    if (/^\s*\.\s*(?:has|get)\s*\(/.test(view.bare.slice(site.to, site.to + 40))) return true;
    const name = /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]*)?=\s*$/.exec(view.bare.slice(Math.max(0, site.offset - 160), site.offset))?.[1];
    if (!name) return false;
    const { queried, changed } = namesOf(view);
    return within(queried, name, site.to, loop.to) && !within(changed, name, site.to, loop.to);
}

/** `return ys.sort()` / `ys.sort(); break;` in a loop statement runs once, not once per element. */
function leavesLoop(bare: string, site: Site, loop: LoopScope): boolean {
    return loop.keyword && (/\b(?:return|throw)\b[^;}]*$/.test(bare.slice(Math.max(0, site.offset - 120), site.offset))
        || /^[^;\n]*[;\n]\s*(?:break|return)\b/.test(bare.slice(site.to, site.to + 80)));
}

// ── the table ────────────────────────────────────────────────────────────────────────────────────────────

const PATTERNS: readonly Pattern[] = [
    {
        key: 'sort', re: /\.\s*(?:sort|toSorted)\s*\(/g, read: readCall,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop),
    },
    { key: 'copy', re: /\[\s*\.\.\.\s*([A-Za-z_$][\w$.]*)\s*,/g, read: readSpread, repeats: growsAccumulator },
    {
        key: 'copy', re: /\{\s*\.\.\.\s*([A-Za-z_$][\w$.]*)\s*,/g, read: readSpread,
        repeats: (view, site, loop) => growsAccumulator(view, site, loop) && addsKeys(view, site, loop),
    },
    {
        key: 'copy', re: /\.\s*concat\s*\(/g, read: readCall,
        repeats: (view, site, loop) => growsAccumulator(view, site, loop) && startsAsArray(view, site, loop),
    },
    {
        key: 'drain', re: /\.\s*(?:shift\s*\(\s*\)|splice\s*\(\s*0\s*,\s*1\s*\))/g, read: readCall,
        repeats: (view, site, loop) => isOuterCollection(view, site, loop) && !isSlidingWindow(view.bare, site),
    },
    {
        key: 'rebuild', re: /(?<![\w$.])new\s+(?:Map|Set)\b/g, read: readConstruction,
        repeats: (view, site, loop) => loop.collection && isOuterCollection(view, site, loop) && isLookup(view, site, loop),
    },
];

function hitsOf(view: TextView): Hit[] {
    const bare = view.bare;
    const found: Array<Site & { pattern: Pattern }> = [];
    for (const pattern of PATTERNS) {
        for (const m of bare.matchAll(pattern.re)) {
            const site = pattern.read(bare, m);
            if (site) found.push({ ...site, pattern });
        }
    }
    if (found.length === 0) return [];
    const hits: Hit[] = [];
    for (const [site, loop] of innermostEnclosing(found, loopScopes(view))) {
        const { key, repeats } = site.pattern;
        if (loop.kind === 'function' || leavesLoop(bare, site, loop) || !repeats(view, site, loop)) continue;
        hits.push({
            offset: site.offset, length: site.to - site.offset,
            key: `${loop.kind}>${key}:${freeNames(site.collection)[0] ?? ''}`,
            params: { loop: loop.kind, call: key, collection: site.collection },
        });
    }
    return hits;
}

export const superlinearInLoop: DeltaRule = {
    id: 'superlinear-in-loop',
    version: 1,
    dimension: 'performance',
    reads: ['content'],
    derive(input) {
        return stateSides(superlinearInLoop, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf, severity: 'warn' }, input);
    },
};
