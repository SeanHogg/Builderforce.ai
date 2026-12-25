/**
 * rules/support/arrayOrigin.ts — whether a name or path holds an array, by what the file declares or gives it (text
 * over masked source, no types). Strings share `.concat` and `.slice` with arrays, so a rule about arrays asks here.
 */

import { declarationAt, initializerOf, namesOf, pathOf, valueAt } from './declarations.js';
import { matchOpen, type TextView } from './files.js';
import { chainEnd, startsStatement } from './statements.js';

/** Most assignments, or fields of one name, read for one path. */
const MAX_READ = 64;
/** Longest type annotation read. */
const MAX_TYPE = 200;
/** Methods whose result is an array (`slice` and `concat` also belong to strings). */
const ARRAY_METHODS: ReadonlySet<string> = new Set(['map', 'filter', 'flatMap', 'flat', 'split', 'sort', 'toSorted', 'reverse', 'toReversed', 'toSpliced', 'fill']);
const ARRAY_CALLEE = /(?<![\w$.])(?:(?:new\s+)?Array|Array\s*\.\s*(?:from|of)|Object\s*\.\s*(?:keys|values|entries))$/;

/** Whether a whole expression is an array: a literal, an array constructor, or a call that returns one. */
export function isArrayValue(expr: string): boolean {
    const value = expr.trim().replace(/\s(?:as|satisfies)\s[^()]*$/, '').trimEnd();
    if (value.startsWith('[')) return value.endsWith(']') && matchOpen(value, value.length - 1) === 0;
    if (!value.endsWith(')')) return false;
    const callee = value.slice(0, Math.max(0, matchOpen(value, value.length - 1))).trimEnd().replace(/<[^()]{0,200}>$/, '');
    const method = /\.\s*([\w$]+)$/.exec(callee)?.[1];
    return ARRAY_CALLEE.test(callee) || (method !== undefined && ARRAY_METHODS.has(method));
}

const ARRAY_TYPE = /^\s*(?:readonly\s[^|&]*\[\s*\]|(?:Readonly)?Array\s*<|[^|&=]*\[\s*\]\s*$)/;

/** Whether the name at `at` is annotated with an array type (`rows: Row[]`, `rows?: Array<Row>`). */
function hasArrayType(view: TextView, at: number): boolean {
    const type = /^#?[\w$]+\s*(?:[?!]\s*)?:([^=;,)\n]*)/.exec(view.structure.slice(at, at + MAX_TYPE))?.[1];
    return type !== undefined && ARRAY_TYPE.test(type);
}

const isArrayAt = (view: TextView, at: number): boolean => hasArrayType(view, at) || isArrayValue(valueAt(view, at) ?? '');

const FIELD = /#?[A-Za-z_$][\w$]*(?=\s*(?:[?!]\s*)?[:=](?![=>]))/g;
const MODIFIER = /(?<![\w$.])(?:public|private|protected|readonly|static|declare|override)\s+$/;

/** Name → where a class field or a constructor's parameter property of that name may be declared. */
function fieldsOf(view: TextView): ReadonlyMap<string, readonly number[]> {
    return view.memo('fields', () => {
        const out = new Map<string, number[]>();
        for (const { 0: name, index } of view.structure.matchAll(FIELD)) {
            if (!MODIFIER.test(view.structure.slice(Math.max(0, index - 20), index)) && !startsStatement(view.structure, index)) continue;
            const at = out.get(name);
            if (at) at.push(index); else out.set(name, [index]);
        }
        return out;
    });
}

/** Whether the object literal `value` holds an array under `key` (`{ rows: [] }`). */
function hasArrayProperty(value: string, key: string): boolean {
    for (const m of value.matchAll(/(?<![\w$.])([\w$]+)\s*:/g)) {
        const at = m.index + m[0].length;
        if (m[1] === key && isArrayValue(value.slice(at, chainEnd(value, at)))) return true;
    }
    return false;
}

function compute(view: TextView, path: string, at: number): boolean {
    const parts = path.split('.'), name = parts[parts.length - 1]!, root = parts[0]!;
    const declared = declarationAt(view, root, at);
    if (parts.length === 1) {
        if (!declared) return false;
        if (isArrayAt(view, declared.offset)) return true;
    } else if (root === 'this') {
        if (parts.length === 2 && (fieldsOf(view).get(name) ?? []).slice(0, MAX_READ).some((field) => isArrayAt(view, field))) return true;
    } else if (declared && hasArrayProperty(initializerOf(view, declared) ?? '', name)) return true;
    return (namesOf(view).assigned.get(path) ?? []).slice(0, MAX_READ)
        .some((use) => isArrayValue(valueAt(view, use.offset) ?? '') && declarationAt(view, root, use.offset) === declared);
}

/** Whether the path read at `at` holds an array: by its type, its first value, or another value the file gives it. */
export function isArrayPath(view: TextView, expr: string, at: number): boolean {
    const known = view.memo('arrayPaths', () => new Map<string, boolean>());
    const path = pathOf(expr), key = `${path}@${declarationAt(view, path.split('.', 1)[0]!, at)?.offset ?? ''}`;
    let is = known.get(key);
    if (is === undefined) known.set(key, is = compute(view, path, at));
    return is;
}
