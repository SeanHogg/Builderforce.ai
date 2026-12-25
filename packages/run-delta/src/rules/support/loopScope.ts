/**
 * rules/support/loopScope.ts — what a rule needs to tell work REPEATED by a loop from work on the loop's own
 * element, by text over masked source (for `superlinear-in-loop`, C6.1):
 *
 *  - {@link loopScopes}: every loop whose size is not a constant ({@link iterationsOf} plus `while` / `do` and
 *    non-`length` `for` loops), and every nested arrow function, which ends the loop's reach (its body does not
 *    run once per element);
 *  - {@link namesOf}: where each name is declared, assigned, changed or looked up, so "bound inside this loop" is
 *    a binary search, never a scan of the body;
 *  - {@link isConstantSize}: a collection that cannot grow (a literal, a `SCREAMING_CASE` constant).
 *
 * Each index is computed once per {@link TextView}.
 */

import { firstAtOrAfter, matchClose, matchOpen, type TextView } from './files.js';
import { isOuterIteration, iterationsOf } from './iteration.js';
import { loopsOf } from './loops.js';
import { declarationsOf } from './statements.js';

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

/** Longest declaration pattern, callback head or initializer read (bounds the work per match). */
const MAX_SPAN = 400;
const IDENT = /[A-Za-z_$][\w$]*/g;
const CONSTANT = /^[A-Z][A-Z0-9_]+$/;
/** Names that say nothing about where a collection comes from. */
const NEUTRAL: ReadonlySet<string> = new Set(['Object', 'Array', 'Map', 'Set', 'new', 'as', 'const', 'readonly', 'await', 'true', 'false', 'null', 'undefined']);

/** The free names of an expression: identifiers that are not property reads (a spread's operand is free). */
export function freeNames(expr: string): string[] {
    const out = new Set<string>();
    for (const m of expr.matchAll(IDENT)) {
        const property = expr[m.index - 1] === '.' && expr.slice(Math.max(0, m.index - 3), m.index) !== '...';
        if (!property && !NEUTRAL.has(m[0])) out.add(m[0]);
    }
    return [...out];
}

// ── names ────────────────────────────────────────────────────────────────────────────────────────────────

type Offsets = Map<string, Array<{ offset: number }>>;

export interface NameIndex {
    declared: Offsets;
    assigned: Offsets;
    /** `name.push(…)`, `name.add(…)`, …: changed in place. */
    changed: Offsets;
    /** `name.has(…)` / `name.get(…)`: used as a lookup. */
    queried: Offsets;
}

const DECLARE = /(?<![\w$.])(?:const|let|var)\s+/g;
const ASSIGN = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*=(?![=>])/g;
const CHANGE = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*\.\s*(?:push|unshift|splice|add|set|delete|clear)\s*\(/g;
const QUERY = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*\.\s*(?:has|get)\s*\(/g;

function note(index: Offsets, name: string, offset: number): void {
    const at = index.get(name);
    if (at) at.push({ offset }); else index.set(name, [{ offset }]);
}

/** Every name a regex captures first → its offsets, ascending. */
function captured(re: RegExp, bare: string): Offsets {
    const out: Offsets = new Map();
    for (const m of bare.matchAll(re)) note(out, m[1]!, m.index);
    return out;
}

function declaredNames(view: TextView): Offsets {
    const out: Offsets = new Map();
    for (const m of view.bare.matchAll(DECLARE)) {
        const at = m.index + m[0].length;
        const window = view.bare.slice(at, at + MAX_SPAN);
        const pattern = /^[{[]/.test(window) ? window.slice(0, matchClose(window, 0) + 1) : (/^[\w$]+/.exec(window)?.[0] ?? '');
        for (const id of pattern.matchAll(IDENT)) note(out, id[0], at);
    }
    for (const it of iterationsOf(view)) for (const name of it.bindings) note(out, name, it.from);
    for (const at of out.values()) at.sort((a, b) => a.offset - b.offset);
    return out;
}

export function namesOf(view: TextView): NameIndex {
    return view.memo('nameIndex', () => ({
        declared: declaredNames(view),
        assigned: captured(ASSIGN, view.bare),
        changed: captured(CHANGE, view.bare),
        queried: captured(QUERY, view.bare),
    }));
}

/** Whether `index` places `name` in `[from, to)`. */
export function within(index: Offsets, name: string, from: number, to: number): boolean {
    const at = index.get(name);
    return at !== undefined && (at[firstAtOrAfter(at, from)]?.offset ?? to) < to;
}

// ── constant size ────────────────────────────────────────────────────────────────────────────────────────

/** A literal array with no spread, or the first few elements of anything. */
const isBoundedText = (expr: string): boolean =>
    (/^\s*\[/.test(expr) && !expr.includes('...')) || /\.\s*slice\s*\(\s*0\s*,\s*\d+\s*\)$/.test(expr);

/** Whether a collection expression cannot grow with the input; `ignored` names are bound by the expression itself. */
export function isConstantSize(view: TextView, expr: string, ignored: (name: string) => boolean = () => false): boolean {
    if (isBoundedText(expr)) return true;
    const literals = view.memo('literalNames', () => new Map<string, boolean>());
    return freeNames(expr).every((name) => {
        if (ignored(name) || CONSTANT.test(name)) return true;
        let known = literals.get(name);
        if (known === undefined) literals.set(name, (known = isLiteralName(view, name)));
        return known;
    });
}

/** A name declared once in the file as a literal, never reassigned or changed in place. */
function isLiteralName(view: TextView, name: string): boolean {
    const span = declarationsOf(view).get(name);
    const { declared, assigned, changed } = namesOf(view);
    if (!span || span[1] - span[0] > MAX_SPAN || changed.has(name)) return false;
    if (declared.get(name)?.length !== 1 || (assigned.get(name)?.length ?? 0) > 1) return false;
    const text = view.bare.slice(span[0], span[1]);
    const value = text.slice(text.indexOf('=') + 1);
    return isBoundedText(value) || freeNames(value).every((n) => CONSTANT.test(n));
}

// ── scopes ───────────────────────────────────────────────────────────────────────────────────────────────

/** Every arrow function's body span, by one bracket-stack pass (an expression body ends at `,`, `;` or its closer). */
export function arrowBodies(bare: string): Array<{ from: number; to: number }> {
    const out: Array<{ from: number; to: number }> = [];
    /** An open bracket (`from` ≥ 0 when it is an arrow's block body), or an open expression body. */
    const stack: Array<{ from: number; expression: boolean }> = [];
    let blockAt = -1;
    const endExpressions = (to: number): void => {
        while (stack[stack.length - 1]?.expression) out.push({ from: stack.pop()!.from, to });
    };
    for (let i = 0; i < bare.length; i++) {
        const ch = bare[i]!;
        if (ch === '(' || ch === '[' || ch === '{') stack.push({ from: i === blockAt ? i : -1, expression: false });
        else if (ch === ')' || ch === ']' || ch === '}') {
            endExpressions(i);
            const open = stack.pop();
            if (open && open.from >= 0) out.push({ from: open.from, to: i + 1 });
        } else if (ch === ',' || ch === ';') endExpressions(i);
        else if (ch === '=' && bare[i + 1] === '>') {
            let body = i + 2;
            while (body < bare.length && /\s/.test(bare[body]!)) body++;
            if (bare[body] === '{') blockAt = body; else stack.push({ from: body, expression: true });
            i = body - 1;
        }
    }
    endExpressions(bare.length);
    return out;
}

const CALLBACK_HEAD = /^\s*(?:async\s+)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]*)?=>\s*/;
/** A loop header that stops at a constant (`i < 3`, `attempt <= MAX_TRIES`). */
const CONSTANT_BOUND = /<=?\s*(?:\d|[A-Z][A-Z0-9_]+\b)/;

export function loopScopes(view: TextView): LoopScope[] {
    return view.memo('loopScopes', () => {
        const bare = view.bare;
        const out: LoopScope[] = [];
        const callbacks = new Set<number>(), iterated = new Set<number>();
        for (const it of iterationsOf(view)) {
            if (!isOuterIteration(it)) continue;
            iterated.add(it.from);
            const keyword = it.kind.startsWith('for-');
            if (!keyword) {
                const head = CALLBACK_HEAD.exec(bare.slice(it.from, it.from + MAX_SPAN));
                if (head) callbacks.add(it.from + head[0].length);
            }
            if (!isConstantSize(view, it.collection)) {
                out.push({ kind: it.kind, from: it.from, to: it.to, bindings: it.bindings, keyword, collection: true });
            }
        }
        for (const loop of loopsOf(view)) {
            if (iterated.has(loop.from) || (loop.kind !== 'for' && loop.kind !== 'while' && loop.kind !== 'do')) continue;
            // The header runs per turn too (`while ((x = queue.shift()))`), so the span starts at its paren.
            const from = loop.kind === 'do' ? loop.from : matchOpen(bare, loop.from - 1);
            if (from < 0 || (loop.kind !== 'do' && CONSTANT_BOUND.test(bare.slice(from, loop.from)))) continue;
            out.push({ kind: loop.kind, from, to: loop.to, bindings: [], keyword: true, collection: false });
        }
        for (const body of arrowBodies(bare)) {
            if (!callbacks.has(body.from)) out.push({ kind: 'function', ...body, bindings: [], keyword: false, collection: false });
        }
        return out;
    });
}
