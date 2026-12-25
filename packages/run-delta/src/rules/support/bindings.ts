/**
 * rules/support/bindings.ts — the names a JS/TS binding pattern or parameter list binds, and the parameters and
 * body of a callback, by one linear scan over masked source (shared by `iteration.ts` and `loopScope.ts`).
 *
 * `{ items: rows }` binds `rows`, not `items`; a type annotation, a default value and a computed key bind nothing.
 * A pattern that is assigned to may hold a path (`[state.rows, n] = …`), which is read whole.
 */

import { matchClose } from './files.js';

export interface Binding {
    name: string;
    /** Where the name starts, in the text scanned. */
    at: number;
    /** Bound inside a `{…}` / `[…]` pattern, so an initializer after it is a default or the whole pattern's value. */
    nested: boolean;
}

/** Longest parameter list or return type read (bounds the work per match). */
const MAX_HEAD = 2000;
const IDENT_AT = /[A-Za-z_$][\w$]*/y;
const PATH_AT = /[A-Za-z_$][\w$]*(?:\.[\w$]+)*/y;
/** Words that lead a binding without being one. */
const LEADERS: ReadonlySet<string> = new Set(['const', 'let', 'var', 'await', 'async', 'function', 'of', 'in', 'public', 'private', 'protected', 'readonly']);

/** The identifier (or path) starting exactly at `at`. */
function identAt(text: string, at: number, form = IDENT_AT): string | undefined {
    form.lastIndex = at;
    return form.exec(text)?.[0];
}

/** From just after a bound name (its annotation, its default): the `,`, `;` or closer that ends it, or the text's end. */
function elementEnd(text: string, from: number): number {
    // The commas of type arguments separate nothing here (`x: Map<A, B>`, `x = new Map<A, B>()`); in a value, `a < b` compares.
    let valued = false, angles = 0, i = from;
    while (i < text.length) {
        const ch = text[i]!;
        if (ch === '(' || ch === '[' || ch === '{') {
            const close = matchClose(text, i);
            if (close < 0) return text.length;
            i = close + 1;
            continue;
        }
        if (ch === ')' || ch === ']' || ch === '}' || ch === ';' || (ch === ',' && angles === 0)) return i;
        const arrow = ch === '=' && text[i + 1] === '>';
        if (ch === '=' && !arrow) { valued = true; angles = 0; }
        else if (ch === '<' && (!valued || /[\w$]<\S/.test(text.slice(i - 1, i + 2)))) angles++;
        else if (ch === '>' && angles > 0) angles--;
        i += arrow ? 2 : 1;
    }
    return i;
}

/** Every name bound by the pattern, declarator list or parameter list that `text` opens with. */
export function bindingNames(text: string): Binding[] {
    const out: Binding[] = [];
    /** The open `{` / `[` patterns. */
    const open: string[] = [];
    let i = 0, key = false;
    while (i < text.length) {
        const ch = text[i]!;
        if (ch === ';') return out;
        if (ch === '{' || (ch === '[' && !key)) { open.push(ch); key = ch === '{'; i++; continue; }
        if (ch === '[') {
            const close = matchClose(text, i); // a computed key
            if (close < 0) return out;
            i = close + 1;
            continue;
        }
        if (ch === ':') { key = false; i++; continue; }
        if (ch === ',') { key = open[open.length - 1] === '{'; i++; continue; }
        if (ch === '}' || ch === ']' || ch === ')') {
            if (open.pop() === undefined) return out;
            i = elementEnd(text, i + 1);
            continue;
        }
        const name = identAt(text, i, PATH_AT);
        if (name === undefined) { i++; continue; }
        const end = i + name.length;
        const renamed = key && /^\s*:/.test(text.slice(end, end + 40));
        if (renamed || (open.length === 0 && LEADERS.has(name))) { i = end; continue; }
        if (name !== 'this') out.push({ name, at: i, nested: open.length > 0 }); // `this: Foo` only types the receiver
        i = elementEnd(text, end);
    }
    return out;
}

const CALLBACK_START = /^\s*(?:async\b\s*)?(?:function\b[\s*]*[\w$]*\s*)?(?:<[^()]*>\s*)?/;
const ARROW = /^\s*(?::[^={;]*)?=>\s*/;
const BLOCK = /^\s*(?::[^={;]*)?(?=\{)/;

/** The function a call's arguments open with: its parameter text, and where its body starts (offsets in `args`). */
export function callbackOf(args: string): { params: string; body: number } | undefined {
    const text = args.slice(0, MAX_HEAD);
    const start = CALLBACK_START.exec(text)![0].length;
    const close = text[start] === '(' ? matchClose(text, start) : start + (identAt(text, start)?.length ?? 0) - 1;
    if (close < start) return undefined;
    const rest = text.slice(close + 1);
    const head = (text.slice(0, start).includes('function') ? BLOCK : ARROW).exec(rest);
    return head ? { params: text[start] === '(' ? text.slice(start + 1, close) : text.slice(start, close + 1), body: close + 1 + head[0].length } : undefined;
}
