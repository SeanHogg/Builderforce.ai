/**
 * rules/support/declarations.ts — what each name of one JS/TS source refers to and what is done to it, by text over
 * masked source:
 *
 *  - {@link declarationAt}: which declaration a name refers to at an offset, by block, so a name another function
 *    declares or changes never decides how this one reads;
 *  - {@link namesOf}: where each path (`acc`, `state.rows`) is assigned, changed or looked up, so "changed inside
 *    this loop" is a binary search, never a scan of the body;
 *  - {@link freeUses}: the names an expression reads from outside itself.
 *
 * Each index is computed once per {@link TextView}.
 */

import { bindingNames } from './bindings.js';
import { bracketsOf } from './brackets.js';
import { firstAtOrAfter, type TextView } from './files.js';
import { arrowBodies, type Block, type Span } from './functions.js';
import { innermostEnclosing, iterationsOf } from './iteration.js';
import { chainEnd } from './statements.js';

/** Longest declaration pattern or parameter list read (bounds the work per match). */
const MAX_PATTERN = 400;
/** Longest initializer read. */
const MAX_VALUE = 4000;
/** Most same-named declarations looked at on each side of a use; past it the name reads as unknown. */
const MAX_CANDIDATES = 64;

/** Regex source: a name and the properties read from it (`acc`, `state.rows`, `this.#queue`, `a?.b!.c`). */
export const PATH = String.raw`[A-Za-z_$][\w$]*(?:\s*(?:[?!]\s*)?\.\s*#?[\w$]+)*`;

/** A path as the name index spells it: no whitespace, `?.` or `!`. */
export const pathOf = (text: string): string => text.replace(/\s+|[?!]+(?=\s*(?:\.|$))/g, '');

// ── free names ───────────────────────────────────────────────────────────────────────────────────────────

const IDENT = /[A-Za-z_$][\w$]*/g;
/** Names that say nothing about where a collection comes from. */
const NEUTRAL: ReadonlySet<string> = new Set(['Object', 'Array', 'Map', 'Set', 'new', 'as', 'const', 'readonly', 'await', 'true', 'false', 'null', 'undefined']);

const isSpace = (ch: string | undefined): boolean => ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r';

/** The first char at or after `at` (before or at it, with `step` -1) that is not whitespace. */
function solid(text: string, at: number, step: 1 | -1 = 1): number {
    let i = at;
    while (isSpace(text[i])) i += step;
    return i;
}

/** Whether the name at `at` is a property of what comes before it (`a.b`, `this.#b`) or the tail of a number; a spread's operand is neither. */
function continuesBefore(text: string, at: number): boolean {
    if (at > 0 && /[\w$#]/.test(text[at - 1]!)) return true;
    const p = solid(text, at - 1, -1);
    return text[p] === '.' && !(text[p - 1] === '.' && text[p - 2] === '.');
}

/** The free names of an expression, each at its first use: identifiers that are neither property reads nor object keys (a spread's operand is free). */
export function freeUses(expr: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const { 0: name, index } of expr.matchAll(IDENT)) {
        if (NEUTRAL.has(name) || out.has(name) || continuesBefore(expr, index)) continue;
        if (expr[solid(expr, index + name.length)] === ':') {
            const before = expr[solid(expr, index - 1, -1)];
            if (before === '{' || before === ',') continue;
        }
        out.set(name, index);
    }
    return out;
}

export const freeNames = (expr: string): string[] => [...freeUses(expr).keys()];

// ── declarations ─────────────────────────────────────────────────────────────────────────────────────────

/** One name bound at `offset`, visible in `[from, to)`. */
export interface Declaration extends Span {
    name: string;
    offset: number;
    /** `const name = …` itself, not a parameter, a loop variable or part of a pattern: its initializer is its value. */
    simple: boolean;
}

const DECLARE = /(?<![\w$.])(?:const|let|var)\s+/g;

/** Every function body and brace block of a view. */
export function scopesOf(view: TextView): { bodies: Block[]; blocks: Block[] } {
    return view.memo('functionBodies', () => {
        const blocks: Block[] = [];
        return { bodies: arrowBodies(view.structure, blocks), blocks };
    });
}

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
        for (const b of bindingNames(bare.slice(statement.at, statement.at + MAX_PATTERN))) {
            all.push({ name: b.name, offset: statement.at + b.at, from, to, simple: !b.nested });
        }
    }
    for (const it of iterationsOf(view)) {
        if (it.kind.startsWith('for-')) for (const name of it.bindings) all.push({ name, offset: it.from, from: it.from, to: it.to, simple: false });
    }
    for (const { params, to } of [...bodies, ...blocks]) {
        if (!params) continue;
        for (const b of bindingNames(bare.slice(params.from, Math.min(params.to, params.from + MAX_PATTERN)))) {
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

/** The text the declaration, field or assignment at `offset` gives its name, or undefined (none, or longer than {@link MAX_VALUE}). */
export function valueAt(view: TextView, offset: number): string | undefined {
    const window = view.structure.slice(offset, offset + MAX_VALUE);
    const head = /^[\w$.?!#]+\s*(?::[^;\n]*?)?=(?![=>])/.exec(window);
    if (!head) return undefined;
    const end = chainEnd(window, head[0].length);
    return end === window.length && window.length === MAX_VALUE ? undefined : window.slice(head[0].length, end);
}

/** The text a simple declaration gives its name, or undefined. */
export const initializerOf = (view: TextView, declaration: Declaration): string | undefined =>
    (declaration.simple ? valueAt(view, declaration.offset) : undefined);

// ── uses ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface Use {
    offset: number;
    /** The method called (`push`, `set`, …), `length` when that is what is assigned, or `''`. */
    call: string;
}

export type Uses = ReadonlyMap<string, readonly Use[]>;

/** Path (`acc`, `state.rows`) → where it is … */
export interface NameIndex {
    /** … given a new value (`=`, `+=`, `++`, a destructuring assignment). */
    assigned: Uses;
    /** … changed in place (`.push(…)`, `.set(…)`, `[k] = …`, `.length = …`). */
    changed: Uses;
    /** … used as a lookup (`.has(…)`, `.get(…)`). */
    queried: Uses;
}

const NAME = new RegExp(PATH, 'g');
const CHANGES: ReadonlySet<string> = new Set(['push', 'unshift', 'splice', 'pop', 'shift', 'add', 'set', 'delete', 'clear']);
const QUERIES: ReadonlySet<string> = new Set(['has', 'get']);
const ASSIGNMENT = /\s*(?:\+\+|--|(?:\*\*|<<|>>>?|[-+*/%^]|&&?|\|\|?|\?\?)?=(?![=>]))/y;
/** The end of a pattern that is assigned to: `[a, b] = …`, `({ a } = …)`. */
const PATTERN_END = /[\]}]\s*=(?![=>])/g;

/** Whether an assignment follows at `at`. */
function assigns(bare: string, at: number): boolean {
    ASSIGNMENT.lastIndex = at;
    return ASSIGNMENT.test(bare);
}

/** One pass over the names of a source: what follows each one tells how it is used. */
function nameIndex(view: TextView): NameIndex {
    const bare = view.structure, pairs = bracketsOf(view);
    const assigned: Array<[string, Use]> = [], changed: Array<[string, Use]> = [], queried: Array<[string, Use]> = [];
    for (const { 0: text, index: offset } of bare.matchAll(NAME)) {
        let at = solid(bare, offset + text.length);
        if (bare[at] === '!' && bare[at + 1] !== '=') at = solid(bare, at + 1); // `rows![k] = …`
        const next = bare[at];
        if (next === '(') {
            const dot = text.lastIndexOf('.');
            const call = dot < 0 ? '' : text.slice(dot + 1).trim();
            const uses = CHANGES.has(call) ? changed : QUERIES.has(call) ? queried : undefined;
            if (uses && !continuesBefore(bare, offset)) uses.push([pathOf(text.slice(0, dot)), { offset, call }]);
        } else if (next === '[') {
            if (pairs[at]! > at && assigns(bare, pairs[at]! + 1) && !continuesBefore(bare, offset)) changed.push([pathOf(text), { offset, call: '' }]);
        } else if ((assigns(bare, at) || /(?:\+\+|--)$/.test(bare.slice(Math.max(0, offset - 2), offset))) && !continuesBefore(bare, offset)) {
            const path = pathOf(text);
            assigned.push([path, { offset, call: '' }]);
            if (path.endsWith('.length')) changed.push([path.slice(0, -'.length'.length), { offset, call: 'length' }]);
        }
    }
    for (const { index: close } of bare.matchAll(PATTERN_END)) {
        const open = pairs[close]!;
        if (open < 0 || /[\w$)\]!.]/.test(bare[solid(bare, open - 1, -1)] ?? '')) continue; // `rows[k] = …`, or a declaration
        for (const b of bindingNames(bare.slice(open, Math.min(close + 1, open + MAX_PATTERN)))) assigned.push([b.name, { offset: open + b.at, call: '' }]);
    }
    return { assigned: byName(assigned), changed: byName(changed), queried: byName(queried) };
}

export const namesOf = (view: TextView): NameIndex => view.memo('nameIndex', () => nameIndex(view));

/** Whether `index` places `path` in `[from, to)`, by one of `calls` when given. */
export function within(index: Uses, path: string, from: number, to: number, calls?: readonly string[]): boolean {
    const at = index.get(path) ?? [];
    for (let k = firstAtOrAfter(at, from); k < at.length && at[k]!.offset < to; k++) {
        if (!calls || calls.includes(at[k]!.call)) return true;
    }
    return false;
}

/** Whether `index` holds a use of the declaration's name that means this declaration, other than its own `=`. */
export function changesIn(view: TextView, index: Uses, declaration: Declaration): boolean {
    const at = index.get(declaration.name) ?? [];
    for (let k = firstAtOrAfter(at, declaration.from); k < at.length && at[k]!.offset < declaration.to; k++) {
        if (at[k]!.offset === declaration.offset) continue;
        const meant = declarationAt(view, declaration.name, at[k]!.offset);
        if (meant === declaration || meant === null) return true;
    }
    return false;
}
