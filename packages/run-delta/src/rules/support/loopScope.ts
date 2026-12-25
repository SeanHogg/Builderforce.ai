/**
 * rules/support/loopScope.ts — what a rule needs to tell work REPEATED by a loop from work on the loop's own
 * element, by text over masked source (for `superlinear-in-loop`, C6.1):
 *
 *  - {@link loopScopes}: every loop whose size is not a constant ({@link iterationsOf} plus `while` / `do` and
 *    non-`length` `for` loops), and every nested function, which ends the loop's reach (its body does not run
 *    once per element);
 *  - {@link declarationAt}: which declaration a name refers to at an offset, by block, so a name another function
 *    declares or changes never decides how this one reads;
 *  - {@link namesOf}: where each path (`acc`, `state.rows`) is assigned, changed or looked up, so "changed inside
 *    this loop" is a binary search, never a scan of the body;
 *  - {@link isConstantSize}: a collection that cannot grow (a literal, a `SCREAMING_CASE` or `PascalCase` constant).
 *
 * Each index is computed once per {@link TextView}.
 */

import { bindingNames, callbackOf } from './bindings.js';
import { bracketsOf } from './brackets.js';
import { firstAtOrAfter, type TextView } from './files.js';
import { innermostEnclosing, isControlHead, isOuterIteration, iterationsOf } from './iteration.js';
import { loopsOf } from './loops.js';
import { chainEnd } from './statements.js';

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

/** Longest declaration pattern, parameter list or loop header read (bounds the work per match). */
const MAX_SPAN = 400;
/** Longest initializer read as a literal. */
const MAX_LITERAL = 4000;
const IDENT = /[A-Za-z_$][\w$]*/g;
const CONSTANT = /^[A-Z][\w$]+$/;
/** Names that say nothing about where a collection comes from. */
const NEUTRAL: ReadonlySet<string> = new Set(['Object', 'Array', 'Map', 'Set', 'new', 'as', 'const', 'readonly', 'await', 'true', 'false', 'null', 'undefined']);

interface Span {
    from: number;
    to: number;
}

// ── free names ───────────────────────────────────────────────────────────────────────────────────────────

/** The free names of an expression, each at its first use: identifiers that are neither property reads nor object keys (a spread's operand is free). */
export function freeUses(expr: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const m of expr.matchAll(IDENT)) {
        if (NEUTRAL.has(m[0]) || out.has(m[0])) continue;
        const before = expr.slice(Math.max(0, m.index - 20), m.index), end = m.index + m[0].length;
        if (/(?<!\.\.)\.\s*$/.test(before)) continue;
        if (/[{,]\s*$/.test(before) && /^\s*:/.test(expr.slice(end, end + 20))) continue;
        out.set(m[0], m.index);
    }
    return out;
}

export const freeNames = (expr: string): string[] => [...freeUses(expr).keys()];

/** The parameters of the arrow functions inside an expression (`rows.filter((r) => r.on)`): bound by it, not read from outside. */
function callbackParams(expr: string): Set<string> {
    const heads = expr.matchAll(/(?:\(([^()]{0,200})\)|([A-Za-z_$][\w$]*))\s*=>/g);
    return new Set([...heads].flatMap((m) => bindingNames(m[1] ?? m[2]!).map((b) => b.name)));
}

/** Calls that give back the elements they were handed; any other call's result is unknown. */
const PASS_THROUGH: ReadonlySet<string> = new Set(['Map', 'Set', 'from', 'keys', 'values', 'entries', 'slice', 'filter', 'map', 'concat', 'flat', 'reverse']);

/** Whether the calls an expression makes (before any callback body) all hand back elements it already names. */
export const isKnownSource = (expr: string): boolean =>
    [...expr.split('=>', 1)[0]!.matchAll(/([\w$]+)\s*\(/g)].every((m) => PASS_THROUGH.has(m[1]!));

// ── functions and blocks ─────────────────────────────────────────────────────────────────────────────────

/** A function's body, and where its parameter text is (when it was read). */
export interface FunctionBody extends Span {
    params?: Span;
}

interface Frame {
    open: number;
    /** An arrow's expression body: it ends at `,`, `;` or the closer of the bracket around it. */
    expression: boolean;
    /** The body this frame is, when it is a function's. */
    body?: FunctionBody;
    /** The last paren closed directly inside it: the parameter list of a function that starts next. */
    paren?: Span;
}

/** Between a parameter list and its body: nothing, or a return type. */
const RETURN_TYPE = /^\s*(?::\s*[\w$][^;{}=]*)?$/;

/** The parameter list ending just before `at`, when `paren` is one. */
function paramsBefore(bare: string, paren: Span | undefined, at: number): Span | undefined {
    if (!paren || at - paren.to > MAX_SPAN || !RETURN_TYPE.test(bare.slice(paren.to, at))) return undefined;
    return isControlHead(bare, paren.from) ? undefined : { from: paren.from + 1, to: paren.to - 1 };
}

/**
 * Every function body, `=>` or `(…) {`, by one bracket-stack pass (an expression body ends at `,`, `;` or its
 * closer); `blocks` is filled with every brace span on the way.
 */
export function arrowBodies(bare: string, blocks: Span[] = []): FunctionBody[] {
    const out: FunctionBody[] = [];
    const stack: Frame[] = [{ open: -1, expression: false }];
    let arrow: { at: number; params?: Span } | undefined;
    const top = (): Frame => stack[stack.length - 1]!;
    const endExpressions = (to: number): void => {
        while (top().expression) out.push({ ...stack.pop()!.body!, to });
    };
    for (let i = 0; i < bare.length; i++) {
        const ch = bare[i]!;
        if (ch === '(' || ch === '[') stack.push({ open: i, expression: false });
        else if (ch === '{') {
            const isArrow = arrow?.at === i;
            const params = isArrow ? arrow!.params : paramsBefore(bare, top().paren, i);
            stack.push({ open: i, expression: false, ...(isArrow || params ? { body: { from: i, to: i, ...(params ? { params } : {}) } } : {}) });
        } else if (ch === ')' || ch === ']' || ch === '}') {
            endExpressions(i);
            if (stack.length === 1) continue;
            const { open, body } = stack.pop()!;
            if (body) out.push({ ...body, to: i + 1 });
            if (ch === '}') blocks.push({ from: open, to: i + 1 });
            if (ch === ')') top().paren = { from: open, to: i + 1 };
        } else if (ch === ',' || ch === ';') endExpressions(i);
        else if (ch === '=' && bare[i + 1] === '>') {
            const name = /[A-Za-z_$][\w$]*\s*$/.exec(bare.slice(Math.max(0, i - 80), i));
            const params = paramsBefore(bare, top().paren, i) ?? (name ? { from: i - name[0].length, to: i } : undefined);
            let body = i + 2;
            while (body < bare.length && /\s/.test(bare[body]!)) body++;
            if (bare[body] === '{') arrow = { at: body, ...(params ? { params } : {}) };
            else stack.push({ open: body, expression: true, body: { from: body, to: body, ...(params ? { params } : {}) } });
            i = body - 1;
        }
    }
    endExpressions(bare.length);
    return out;
}

function scopesOf(view: TextView): { bodies: FunctionBody[]; blocks: Span[] } {
    return view.memo('functionBodies', () => {
        const blocks: Span[] = [];
        return { bodies: arrowBodies(view.structure, blocks), blocks };
    });
}

// ── declarations ─────────────────────────────────────────────────────────────────────────────────────────

/** One name bound at `offset`, visible in `[from, to)`. */
export interface Declaration extends Span {
    name: string;
    offset: number;
    /** `const name = …` itself, not a parameter, a loop variable or part of a pattern: its initializer is its value. */
    simple: boolean;
}

const DECLARE = /(?<![\w$.])(?:const|let|var)\s+/g;
/** Most same-named declarations looked at on each side of a use; past it the name reads as unknown. */
const MAX_CANDIDATES = 64;

function byName<T extends { offset: number }>(entries: Iterable<readonly [string, T]>): Map<string, T[]> {
    const out = new Map<string, T[]>();
    for (const [name, entry] of entries) {
        const at = out.get(name);
        if (at) at.push(entry); else out.set(name, [entry]);
    }
    for (const at of out.values()) at.sort((a, b) => a.offset - b.offset);
    return out;
}

function declarations(view: TextView): Map<string, Declaration[]> {
    const bare = view.structure, { bodies, blocks } = scopesOf(view);
    const all: Declaration[] = [];
    // The block is the one around the keyword: a pattern's own braces are not a scope.
    const statements = [...bare.matchAll(DECLARE)].map((m) => ({ offset: m.index, to: m.index + 1, at: m.index + m[0].length }));
    const blockOf = innermostEnclosing(statements, blocks);
    for (const statement of statements) {
        const { from, to } = blockOf.get(statement) ?? { from: 0, to: bare.length };
        for (const b of bindingNames(bare.slice(statement.at, statement.at + MAX_SPAN))) {
            all.push({ name: b.name, offset: statement.at + b.at, from, to, simple: !b.nested });
        }
    }
    for (const it of iterationsOf(view)) {
        if (it.kind.startsWith('for-')) for (const name of it.bindings) all.push({ name, offset: it.from, from: it.from, to: it.to, simple: false });
    }
    for (const { params, to } of bodies) {
        if (!params) continue;
        for (const b of bindingNames(bare.slice(params.from, Math.min(params.to, params.from + MAX_SPAN)))) {
            all.push({ name: b.name, offset: params.from + b.at, from: params.from, to, simple: false });
        }
    }
    return byName(all.map((d) => [d.name, d] as const));
}

/** The declaration `name` refers to at `at`: undefined when the file declares none there, null when it is not worked out. */
export function declarationAt(view: TextView, name: string, at: number): Declaration | undefined | null {
    const all = view.memo('declarationsByName', () => declarations(view)).get(name);
    if (!all) return undefined;
    const next = firstAtOrAfter(all, at + 1);
    const sees = (d: Declaration): boolean => d.from <= at && at < d.to;
    // The nearest one before the use is the innermost; one after it is hoisted (a constant below the function that reads it).
    for (let k = next - 1; k >= 0; k--) {
        if (next - k > MAX_CANDIDATES) return null;
        if (sees(all[k]!)) return all[k]!;
    }
    for (let k = next; k < all.length; k++) {
        if (k - next >= MAX_CANDIDATES) return null;
        if (sees(all[k]!)) return all[k]!;
    }
    return undefined;
}

// ── uses ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface Use {
    offset: number;
    /** The method called (`push`, `set`, …), or `''`. */
    call: string;
}

export type Uses = ReadonlyMap<string, readonly Use[]>;

/** Path (`acc`, `state.rows`) → where it is … */
export interface NameIndex {
    /** … given a new value (`=`, `+=`, `++`). */
    assigned: Uses;
    /** … changed in place (`.push(…)`, `.set(…)`, `[k] = …`). */
    changed: Uses;
    /** … used as a lookup (`.has(…)`, `.get(…)`). */
    queried: Uses;
}

const ASSIGN = /(?<![\w$.])([A-Za-z_$][\w$.]*)\s*(?:\+\+|--|[-+*/%&|^?]{0,3}=(?![=>]))/g;
const CHANGE = /(?<![\w$.])([A-Za-z_$][\w$.]*)\.(push|unshift|splice|pop|shift|add|set|delete|clear)\s*\(/g;
const SET_AT = /(?<![\w$.])([A-Za-z_$][\w$.]*)\[[^\]\n]{0,80}\]\s*=(?![=>])/g;
const QUERY = /(?<![\w$.])([A-Za-z_$][\w$.]*)\.(has|get)\s*\(/g;

const uses = (bare: string, ...patterns: RegExp[]): Uses =>
    byName(patterns.flatMap((re) => [...bare.matchAll(re)].map((m) => [m[1]!, { offset: m.index, call: m[2] ?? '' }] as const)));

export function namesOf(view: TextView): NameIndex {
    return view.memo('nameIndex', () => ({
        assigned: uses(view.structure, ASSIGN),
        changed: uses(view.structure, CHANGE, SET_AT),
        queried: uses(view.structure, QUERY),
    }));
}

/** Whether `index` places `path` in `[from, to)`, by one of `calls` when given. */
export function within(index: Uses, path: string, from: number, to: number, calls?: readonly string[]): boolean {
    const at = index.get(path) ?? [];
    for (let k = firstAtOrAfter(at, from); k < at.length && at[k]!.offset < to; k++) {
        if (!calls || calls.includes(at[k]!.call)) return true;
    }
    return false;
}

// ── constant size ────────────────────────────────────────────────────────────────────────────────────────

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
        if (/^\s*[?!]?\.\s*[\w$]+(?!\s*\(|[\w$])/.test(expr.slice(use + name.length, use + name.length + 80))) return false;
        const declaration = declarationAt(view, name, at);
        return !!declaration && isLiteral(view, declaration);
    });
}

/** The text a simple declaration gives its name, or undefined (none, or longer than {@link MAX_LITERAL}). */
export function initializerOf(view: TextView, declaration: Declaration): string | undefined {
    if (!declaration.simple) return undefined;
    const window = view.structure.slice(declaration.offset, declaration.offset + MAX_LITERAL);
    const head = /^[\w$]+\s*(?::[^;\n]*?)?=(?![=>])/.exec(window);
    if (!head) return undefined;
    const end = chainEnd(window, head[0].length);
    return end === window.length && window.length === MAX_LITERAL ? undefined : window.slice(head[0].length, end);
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

/** Whether `index` holds a use of the declaration's name that means this declaration, other than its own `=`. */
function changesIn(view: TextView, index: Uses, declaration: Declaration): boolean {
    const at = index.get(declaration.name) ?? [];
    for (let k = firstAtOrAfter(at, declaration.from); k < at.length && at[k]!.offset < declaration.to; k++) {
        if (at[k]!.offset === declaration.offset) continue;
        const meant = declarationAt(view, declaration.name, at[k]!.offset);
        if (meant === declaration || meant === null) return true;
    }
    return false;
}

// ── loops ────────────────────────────────────────────────────────────────────────────────────────────────

const COMPARISON = /([\w$.]+)\s*(<=?|>=?)\s*([\w$.]+)/g;

const isConstantNumber = (view: TextView, operand: string, at: number): boolean =>
    /^\d/.test(operand) || (/^[\w$]+$/.test(operand) && isConstantSize(view, operand, at));

/** A header that stops at a constant (`i < 3`, `attempt <= maxTries`), or counts down from one (`let i = 3; i > 0`). */
function isConstantBound(view: TextView, header: string, at: number): boolean {
    return [...header.matchAll(COMPARISON)].some(([, left, operator, right]) => {
        if (operator!.startsWith('<')) return isConstantNumber(view, right!, at);
        const start = /^\(\s*(?:let|var)\s+([\w$]+)\s*=\s*([\w$.]+)\s*;/.exec(header);
        return start?.[1] === left && isConstantNumber(view, start![2]!, at);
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
            if (!isConstantSize(view, it.collection, it.offset)) {
                out.push({ kind: it.kind, from: it.from, to: it.to, bindings: it.bindings, keyword, collection: true });
            }
        }
        for (const loop of loopsOf(view)) {
            if (iterated.has(loop.from) || (loop.kind !== 'for' && loop.kind !== 'while' && loop.kind !== 'do')) continue;
            // The header runs per turn too (`while ((x = queue.shift()))`), so the span starts at its paren.
            const from = loop.kind === 'do' ? loop.from : pairs[loop.from - 1]!;
            if (from < 0 || (loop.kind !== 'do' && isConstantBound(view, bare.slice(from, Math.min(loop.from, from + MAX_SPAN)), from))) continue;
            out.push({ kind: loop.kind, from, to: loop.to, bindings: [], keyword: true, collection: false });
        }
        for (const body of scopesOf(view).bodies) {
            if (!callbacks.has(body.from)) out.push({ kind: 'function', from: body.from, to: body.to, bindings: [], keyword: false, collection: false });
        }
        return out;
    });
}
