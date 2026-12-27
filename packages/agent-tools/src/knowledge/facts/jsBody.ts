/**
 * knowledge/facts/jsBody.ts — the `body` facts of a JS/TS file (PRD 41 §B1, §B3, §C6.1): every call with its enclosing
 * symbol, whether it is awaited and whether it runs per iteration (inside `for`/`while`/`do` — body, condition and
 * update — or a `.map`/`.forEach`/`.reduce`/`.flatMap` callback), and McCabe complexity per named function-like symbol.
 *
 * Enclosing symbols: a top-level function or const-bound function by its name, a class member as `Class.member`, a
 * named function nested in another as `outer.inner`. An anonymous callback belongs to the symbol it is written in (so its
 * calls and decisions count there). No positions: a line moved above a call never moves these facts.
 */

import type { CallFact, ComplexityFact } from '@seanhogg/builderforce-memory/knowledge';
import { calleeText, lastSegment, sameNode, type FactNode } from './factsAst.js';
import { FIELD_TYPES, fieldName } from './jsStructure.js';

/** Iterating methods whose callback runs once per element. */
export const LOOP_METHODS: ReadonlySet<string> = new Set(['map', 'forEach', 'reduce', 'flatMap']);
const LOOPS = new Set(['for_statement', 'for_in_statement', 'while_statement', 'do_statement']);
const DECISIONS = new Set(['if_statement', 'for_statement', 'for_in_statement', 'while_statement', 'do_statement', 'switch_case', 'catch_clause', 'ternary_expression']);
const LOGICAL = new Set(['&&', '||', '??']);
const NAMED_BODIES = new Set(['function_declaration', 'generator_function_declaration', 'method_definition', 'variable_declarator', ...FIELD_TYPES]);
const FUNCTIONS = new Set(['function_declaration', 'generator_function_declaration', 'function_expression', 'function', 'generator_function', 'arrow_function', 'method_definition']);

interface Ctx { enclosing: string; inLoop: boolean; className?: string }

export interface JsBody { calls: CallFact[]; complexity: ComplexityFact[] }

const join = (outer: string, inner: string) => (outer ? `${outer}.${inner}` : inner);

export function jsBody(root: FactNode): JsBody {
    const calls = new Map<string, CallFact>();
    const complexity = new Map<string, number>();

    const call = (callee: string, ctx: Ctx, awaited: boolean) => {
        if (!callee) return;
        const key = `${ctx.enclosing}\u0000${callee}\u0000${awaited}\u0000${ctx.inLoop}`;
        const prior = calls.get(key);
        if (prior) { prior.count += 1; return; }
        calls.set(key, { callee, enclosing: ctx.enclosing, count: 1, ...(awaited ? { awaited: true } : {}), ...(ctx.inLoop ? { inLoop: true } : {}) });
    };
    const decide = (ctx: Ctx) => { if (ctx.enclosing) complexity.set(ctx.enclosing, (complexity.get(ctx.enclosing) ?? 1) + 1); };
    const enter = (name: string, ctx: Ctx): Ctx => {
        const enclosing = join(ctx.enclosing, name);
        if (!complexity.has(enclosing)) complexity.set(enclosing, 1);
        return { enclosing, inLoop: false }; // a named function's body runs when called, not per iteration of an outer loop
    };

    // The children of a bound function belong to its own named scope.
    const namedBody = (n: FactNode, type: string, ctx: Ctx): boolean => {
        let body = n;
        let name: string;
        if (type === 'method_definition') {
            name = n.childForFieldName('name')?.text ?? '';
        } else if (type === 'function_declaration' || type === 'generator_function_declaration') {
            const id = n.childForFieldName('name');
            if (!id) return false;
            name = id.text;
        } else {
            const value = n.childForFieldName('value');
            if (!value || !FUNCTIONS.has(value.type)) return false;
            body = value;
            if (type === 'variable_declarator') {
                const id = n.childForFieldName('name');
                if (id?.type !== 'identifier') return false;
                name = id.text;
            } else {
                const field = fieldName(n);
                if (!field) return false;
                name = field;
            }
        }
        const member = type === 'method_definition' || FIELD_TYPES.has(type);
        const scoped = enter(name, member ? { ...ctx, enclosing: ctx.className ?? ctx.enclosing } : ctx);
        for (const child of body.children) visit(child, scoped);
        return true;
    };

    const visitCall = (n: FactNode, construct: boolean, ctx: Ctx, awaited: boolean): void => {
        const fn = n.childForFieldName(construct ? 'constructor' : 'function');
        const callee = calleeText(fn);
        if (fn?.type !== 'import') call(construct ? `new ${callee}` : callee, ctx, awaited);
        const loopCallback = !construct && fn?.type === 'member_expression' && LOOP_METHODS.has(lastSegment(callee));
        for (const child of n.children) {
            if (loopCallback && child.type === 'arguments') {
                for (const arg of child.children) visit(arg, FUNCTIONS.has(arg.type) ? { ...ctx, inLoop: true } : ctx);
            } else visit(child, ctx);
        }
    };

    const visit = (n: FactNode, ctx: Ctx, awaited = false): void => {
        // Reading type crosses the tree-sitter boundary. Read it once per node.
        const type = n.type;
        if (type === 'class_declaration' || type === 'abstract_class_declaration' || type === 'class') {
            const name = n.childForFieldName('name')?.text;
            const inner = name ? { ...ctx, className: join(ctx.enclosing, name) } : ctx;
            for (const c of n.children) visit(c, inner);
            return;
        }
        if (NAMED_BODIES.has(type) && namedBody(n, type, ctx)) return;
        if (type === 'await_expression' || (type === 'parenthesized_expression' && awaited)) {
            for (const c of n.namedChildren) visit(c, ctx, true);
            return;
        }
        if (type === 'call_expression' || type === 'new_expression') {
            visitCall(n, type === 'new_expression', ctx, awaited);
            return;
        }
        // Decisions and loops.
        if (DECISIONS.has(type)) decide(ctx);
        if (type === 'binary_expression' && LOGICAL.has(n.childForFieldName('operator')?.text ?? '')) decide(ctx);
        if (LOOPS.has(type)) {
            // Everything of a loop runs per iteration (its body, a `while` / `for` condition and update) except a `for`
            // initializer and a `for…of`/`for…in` iterable, which run once.
            const once = [n.childForFieldName('initializer'), type === 'for_in_statement' ? n.childForFieldName('right') : null];
            for (const c of n.children) visit(c, once.some((o) => sameNode(c, o)) ? ctx : { ...ctx, inLoop: true });
            return;
        }
        for (const c of n.children) visit(c, ctx);
    };
    visit(root, { enclosing: '', inLoop: false });
    return {
        calls: [...calls.values()],
        complexity: [...complexity].map(([symbol, cyclomatic]) => ({ symbol, cyclomatic })),
    };
}

/** For the entry-point module: whether a call's arguments end in a function (the handler). */
export const isFunctionNode = (n: FactNode | undefined): boolean => !!n && FUNCTIONS.has(n.type);
