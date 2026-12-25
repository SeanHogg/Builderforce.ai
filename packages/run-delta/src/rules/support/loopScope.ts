/**
 * rules/support/loopScope.ts — what a rule needs to tell work REPEATED by a loop from work on the loop's own
 * element, by text over masked source (for `superlinear-in-loop`, C6.1):
 *
 *  - {@link loopScopes}: every loop whose size is not a constant ({@link iterationsOf} plus `while` / `do` and
 *    non-`length` `for` loops), and every nested function, which ends the loop's reach (its body does not run
 *    once per element);
 *  - {@link isConstantSize}: a collection that cannot grow (a literal, a `SCREAMING_CASE` or `PascalCase` constant).
 *
 * What a name refers to is read from `declarations.ts`. Each index is computed once per {@link TextView}.
 */

import { bindingNames, callbackOf } from './bindings.js';
import { bracketsOf } from './brackets.js';
import { changesIn, declarationAt, freeNames, freeUses, initializerOf, namesOf, scopesOf, type Declaration } from './declarations.js';
import type { TextView } from './files.js';
import { isOuterIteration, iterationsOf } from './iteration.js';
import { loopsOf } from './loops.js';

export { freeNames } from './declarations.js';
export { arrowBodies } from './functions.js';

export interface LoopScope {
    /** An iteration kind (`for-of`, `map`, `filter`, …), `for` / `while` / `do`, or `function`. */
    kind: string;
    from: number;
    to: number;
    bindings: readonly string[];
    /** Runs a statement body (`for` / `while` / `do`), so a `return` or `break` in it leaves the loop. */
    keyword: boolean;
    /** Iterates a known collection (not a `while`, `do` or counting loop, nor a function). */
    collection: boolean;
}

/** Longest loop header read (bounds the work per match). */
const MAX_HEADER = 400;
const CONSTANT = /^[A-Z][\w$]+$/;

// ── constant size ────────────────────────────────────────────────────────────────────────────────────────

/** The parameters of the arrow functions inside an expression (`rows.filter((r) => r.on)`): bound by it, not read from outside. */
function callbackParams(expr: string): Set<string> {
    if (!expr.includes('=>')) return new Set();
    const heads = expr.matchAll(/(?:\(([^()]{0,200})\)|([A-Za-z_$][\w$]*))\s*=>/g);
    return new Set([...heads].flatMap((m) => bindingNames(m[1] ?? m[2]!).map((b) => b.name)));
}

/** Calls that give back the elements they were handed; any other call's result is unknown. */
const PASS_THROUGH: ReadonlySet<string> = new Set(['Map', 'Set', 'from', 'keys', 'values', 'entries', 'slice', 'filter', 'map', 'concat', 'flat', 'reverse']);

/** Whether the calls an expression makes (before any callback body) all hand back elements it already names. */
export const isKnownSource = (expr: string): boolean =>
    [...expr.split('=>', 1)[0]!.matchAll(/([\w$]+)\s*\(/g)].every((m) => PASS_THROUGH.has(m[1]!));

/** A literal array with no spread, or the first few elements of anything. */
const isBoundedText = (expr: string): boolean =>
    (/^\s*\[/.test(expr) && !expr.includes('...')) || /\.\s*slice\s*\(\s*0\s*,\s*\d+\s*\)$/.test(expr);

/**
 * Whether a collection expression at `at` cannot grow with the input. A name counts when its own declaration is a
 * literal; reading a property of one does not (`state.rows` grows, whatever `state` started as).
 */
export function isConstantSize(view: TextView, expr: string, at: number): boolean {
    if (isBoundedText(expr)) return true;
    const own = callbackParams(expr);
    return isKnownSource(expr) && [...freeUses(expr)].every(([name, use]) => {
        if (CONSTANT.test(name) || own.has(name)) return true;
        if (/^\s*[?!]?\.\s*#?[\w$]+(?!\s*\(|[\w$])/.test(expr.slice(use + name.length, use + name.length + 80))) return false;
        const declaration = declarationAt(view, name, at);
        return !!declaration && isLiteral(view, declaration);
    });
}

/** A name declared as a literal and, wherever that declaration is the one meant, never reassigned or changed in place. */
function isLiteral(view: TextView, declaration: Declaration): boolean {
    const known = view.memo('literals', () => new Map<Declaration, boolean>());
    let literal = known.get(declaration);
    if (literal === undefined) {
        const value = initializerOf(view, declaration)?.trim();
        const { assigned, changed } = namesOf(view);
        literal = !!value && (isBoundedText(value) || (isKnownSource(value) && freeNames(value).every((n) => CONSTANT.test(n))))
            && ![assigned, changed].some((index) => changesIn(view, index, declaration));
        known.set(declaration, literal);
    }
    return literal;
}

// ── loops ────────────────────────────────────────────────────────────────────────────────────────────────

const COMPARISON = /([\w$.]+)\s*(<=?|>=?)\s*([\w$.]+)/g;

const isConstantNumber = (view: TextView, operand: string, at: number): boolean =>
    /^\d/.test(operand) || (/^[\w$]+$/.test(operand) && isConstantSize(view, operand, at));

/**
 * A header that stops at a constant (`i < 3`, `attempt <= maxTries`), or counts down from one (`let i = 3; i > 0`).
 * A list's length is no count of turns: `out.length < 500` limits the list, and the loop may run on without filling it.
 */
function isConstantBound(view: TextView, from: number, to: number): boolean {
    const header = view.structure.slice(from, Math.min(to, from + MAX_HEADER));
    return [...header.matchAll(COMPARISON)].some(([, left, operator, right]) => {
        if (/\.(?:length|size)$/.test(left!)) return false;
        if (operator!.startsWith('<')) return isConstantNumber(view, right!, from);
        const start = /^\(\s*(?:let|var)\s+([\w$]+)\s*=\s*([\w$.]+)\s*;/.exec(header);
        return start?.[1] === left && isConstantNumber(view, start![2]!, from);
    });
}

export function loopScopes(view: TextView): LoopScope[] {
    return view.memo('loopScopes', () => {
        const bare = view.structure, pairs = bracketsOf(view);
        const out: LoopScope[] = [];
        const callbacks = new Set<number>(), iterated = new Set<number>();
        for (const it of iterationsOf(view)) {
            if (!isOuterIteration(it)) continue;
            iterated.add(it.from);
            const keyword = it.kind.startsWith('for-');
            if (!keyword) {
                const callback = callbackOf(bare.slice(it.from, it.to));
                if (callback) callbacks.add(it.from + callback.body);
            }
            // `for (let i = 0; i < 5 && i < xs.length; i++)` turns at most five times, whatever `xs` holds.
            const counted = it.kind === 'for-index' && isConstantBound(view, pairs[it.from - 1]!, it.from);
            if (!counted && !isConstantSize(view, it.collection, it.offset)) {
                out.push({ kind: it.kind, from: it.from, to: it.to, bindings: it.bindings, keyword, collection: true });
            }
        }
        for (const loop of loopsOf(view)) {
            if (iterated.has(loop.from) || (loop.kind !== 'for' && loop.kind !== 'while' && loop.kind !== 'do')) continue;
            // The header runs per turn too (`while ((x = queue.shift()))`), so the span starts at its paren.
            const from = loop.kind === 'do' ? loop.from : pairs[loop.from - 1]!;
            if (from < 0 || (loop.kind !== 'do' && isConstantBound(view, from, loop.from))) continue;
            out.push({ kind: loop.kind, from, to: loop.to, bindings: [], keyword: true, collection: false });
        }
        for (const body of scopesOf(view).bodies) {
            if (!callbacks.has(body.from)) out.push({ kind: 'function', from: body.from, to: body.to, bindings: [], keyword: false, collection: false });
        }
        return out;
    });
}
