/**
 * traceRecorder/instrumentSource.ts — the PURE source transform of the trace recorder.
 *
 * Every NAMED function of a module gets its body routed through `__bfT(name, line, paramNames, args, thunk)`,
 * which the per-file recorder (`traceRuntime.ts`) answers by recording one call and running the thunk.
 * Text is only ever INSERTED — never a newline — so every original line number survives, and the module
 * runs exactly as before (an arrow thunk keeps `this`, `arguments`, `super` and `new.target` lexical).
 *
 * The per-file binding: line 1 gains one hoisted function declaration, `function __bfT(n,l,p,a,f){…}`, that
 * lazily binds `globalThis.__bfTraceFor("<root-relative file>")` on its first call (a declaration, not a
 * `const`, so a circular import that calls into the module before its body ran still works). With no recorder
 * installed it runs the thunk straight through.
 *
 * Known limits (documented, not fixed):
 *  - `Function.prototype.toString()` of an instrumented function contains the `__bfT(…)` wrapper, so a function
 *    serialized by its source text (a worker/`vm` snippet, a structured-clone shim) breaks in another context.
 *  - An `async` function's recorded call adds a few microtask ticks before its promise settles, so the ordering
 *    of unrelated microtasks can differ from the untraced program.
 *  - A function that redeclares one of its own parameters (`var opts`, `function opts(){}`) or declares
 *    `var arguments` is left uninstrumented: moving its body into a thunk would change those bindings.
 */

import { parse } from '@babel/parser';
import { MAX_RECORDED_ARGS } from './recordedValues.js';

export interface InstrumentOptions {
    /** Root-relative, forward-slash path the recorder reports for this module. */
    file: string;
    /**
     * Maps a position of `code` (1-based line, 0-based column) to the line of the ORIGINAL source when `code`
     * is transpiled output carrying a source map; undefined keeps the line of `code`.
     */
    mapLine?: (line: number, column: number) => number | undefined;
}

export interface InstrumentResult { code: string; functions: number }

/** The name of the per-module hoisted binder; its presence marks a module as already instrumented. */
export const TRACE_BINDER = '__bfT';

interface AstNode { type: string; start: number; end: number; loc: { start: { line: number; column: number } }; [key: string]: any }

const SKIP_KEYS = new Set([
    'loc', 'start', 'end', 'extra', 'range', 'errors', 'tokens', 'comments',
    'leadingComments', 'trailingComments', 'innerComments',
    'typeAnnotation', 'returnType', 'typeParameters', 'typeArguments', 'superTypeParameters', 'superTypeArguments', 'implements', 'predicate',
]);

/** TypeScript nodes that still hold runnable code; every other `TS*` node is a type and is not entered. */
const TS_CODE_NODES = new Set([
    'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion', 'TSInstantiationExpression',
    'TSParameterProperty', 'TSEnumDeclaration', 'TSEnumMember', 'TSModuleDeclaration', 'TSModuleBlock', 'TSExportAssignment',
]);

type PluginSet = string[];

/** The parser plugin sets to try, in order, for this file's extension. */
function pluginSets(file: string): PluginSet[] {
    const ext = /\.([a-z]+)$/i.exec(file)?.[1]?.toLowerCase() ?? '';
    const decorators = 'decorators-legacy';
    if (ext === 'tsx') return [['typescript', 'jsx', decorators]];
    if (ext === 'ts' || ext === 'mts' || ext === 'cts') return [['typescript', decorators], ['typescript', 'jsx', decorators]];
    if (ext === 'js' || ext === 'mjs' || ext === 'cjs' || ext === 'jsx') return [['jsx', decorators], ['typescript', 'jsx', decorators], ['typescript', decorators]];
    return [['typescript', 'jsx', decorators], ['typescript', decorators], ['jsx', decorators]];
}

function parseModule(code: string, file: string): AstNode | undefined {
    for (const plugins of pluginSets(file)) {
        try {
            return parse(code, {
                sourceType: 'unambiguous',
                plugins: plugins as never,
                allowReturnOutsideFunction: true,
                allowAwaitOutsideFunction: true,
                allowSuperOutsideMethod: true,
                allowUndeclaredExports: true,
                errorRecovery: false,
            }) as unknown as AstNode;
        } catch {
            // Try the next plugin set; a source none of them parses is left untouched.
        }
    }
    return undefined;
}

interface Insertion { pos: number; text: string }

const isNode = (v: unknown): v is AstNode => !!v && typeof v === 'object' && typeof (v as AstNode).type === 'string';

/** A property key's static name; undefined when computed or not a plain name. */
function keyName(key: AstNode | undefined, computed: boolean | undefined): string | undefined {
    if (!key || computed) return undefined;
    if (key.type === 'Identifier') return key.name;
    if (key.type === 'StringLiteral') return String(key.value);
    if (key.type === 'NumericLiteral') return String(key.value);
    if (key.type === 'PrivateName') return `#${key.id.name}`;
    return undefined;
}

const FUNCTION_TYPES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod']);

/** The parameters as the recorder reports them: names, plus (arrows) the source of each value. */
function paramInfo(params: AstNode[]): { names: string[]; values: string[] } {
    const names: string[] = [];
    const values: string[] = [];
    // A TypeScript `this` parameter is erased: it is not a runtime argument, so it must not shift the numbering.
    const runtimeParams = params.filter((p) => !(p.type === 'Identifier' && p.name === 'this'));
    runtimeParams.forEach((raw, index) => {
        if (names.length >= MAX_RECORDED_ARGS) return;
        let p = raw.type === 'TSParameterProperty' ? (raw.parameter as AstNode) : raw;
        if (p.type === 'AssignmentPattern') p = p.left as AstNode;
        if (p.type === 'RestElement') p = p.argument as AstNode;
        if (p.type === 'Identifier') {
            names.push(p.name);
            values.push(p.name);
        } else {
            names.push(`arg${index}`);
            values.push('void 0');
        }
    });
    return { names, values };
}

/** Every identifier a binding pattern declares. */
function patternNames(p: AstNode | null | undefined, into: Set<string>): void {
    if (!p) return;
    switch (p.type) {
        case 'Identifier': into.add(p.name); break;
        case 'TSParameterProperty': patternNames(p.parameter as AstNode, into); break;
        case 'AssignmentPattern': patternNames(p.left as AstNode, into); break;
        case 'RestElement': patternNames(p.argument as AstNode, into); break;
        case 'ArrayPattern': for (const e of p.elements as Array<AstNode | null>) patternNames(e, into); break;
        case 'ObjectPattern': for (const prop of p.properties as AstNode[]) patternNames(prop.type === 'RestElement' ? prop : (prop.value as AstNode), into); break;
        default: break;
    }
}

/**
 * Names a function body declares in the FUNCTION's scope: `var`s (they hoist through blocks, not through nested
 * functions) and function declarations (conservatively, nested ones too: sloppy mode hoists those as `var`s).
 */
function hoistedNames(node: unknown, into: Set<string>): void {
    if (Array.isArray(node)) { for (const item of node) hoistedNames(item, into); return; }
    if (!isNode(node)) return;
    if (node.type === 'FunctionDeclaration') { if (node.id?.name) into.add(node.id.name); return; }
    if (FUNCTION_TYPES.has(node.type) || node.type === 'FunctionExpression' || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') return;
    if (node.type === 'VariableDeclaration' && node.kind === 'var') {
        for (const d of node.declarations as AstNode[]) patternNames(d.id as AstNode, into);
    }
    for (const key of Object.keys(node)) {
        if (!SKIP_KEYS.has(key)) hoistedNames(node[key], into);
    }
}

/** True when moving `node`'s body into a thunk would turn one of its own declarations into a NEW binding. */
function redeclaresOwnBinding(node: AstNode): boolean {
    const declared = new Set<string>();
    hoistedNames((node.body as AstNode).body, declared);
    if (declared.size === 0) return false;
    if (declared.has('arguments')) return true;
    const params = new Set<string>();
    for (const p of (node.params ?? []) as AstNode[]) patternNames(p, params);
    for (const name of declared) if (params.has(name)) return true;
    return false;
}

class Instrumenter {
    readonly insertions: Insertion[] = [];
    functions = 0;

    constructor(private readonly mapLine: InstrumentOptions['mapLine'], private readonly code: string) {}

    /** `;` when the statement ending at `end` has none — text inserted right after a directive must not extend it. */
    private terminator(end: number): string {
        return this.code[end - 1] === ';' ? '' : ';';
    }

    /** The name an expression function gets from where it is bound; undefined when anonymous. */
    private inferredName(node: AstNode, parent: AstNode | undefined): string | undefined {
        if (!parent) return undefined;
        if (parent.type === 'VariableDeclarator' && parent.init === node && parent.id?.type === 'Identifier') return parent.id.name;
        // tsx/esbuild's `keepNames` output: `__name(fn, "name")`.
        if (parent.type === 'CallExpression' && parent.callee?.type === 'Identifier' && parent.callee.name === '__name' && parent.arguments?.[0] === node) {
            const label = parent.arguments[1] as AstNode | undefined;
            return label?.type === 'StringLiteral' ? String(label.value) : undefined;
        }
        if (parent.type === 'ObjectProperty' && parent.value === node) return keyName(parent.key, parent.computed);
        if (parent.type === 'AssignmentExpression' && parent.right === node) {
            const left = parent.left as AstNode;
            if (left.type === 'Identifier') return left.name;
            if (left.type === 'MemberExpression') return keyName(left.property, left.computed);
        }
        return undefined;
    }

    /** Wraps one function (children first, so nested insertions are generated innermost first). */
    private fn(node: AstNode, name: string | undefined): void {
        // `__name`, `__async`, `__spreadValues`… are the helpers a transpiler (tsx/esbuild) injects into the module,
        // not the project's code: neither they nor the closures inside them are recorded.
        if (name?.startsWith('__')) return;
        for (const param of node.params ?? []) this.visit(param, node, undefined);
        this.visit(node.body, node, undefined);
        const body = node.body as AstNode | undefined;
        if (!name || !body || node.generator || node.declare) return;
        // `() => x`: a constant accessor (the transpiler's `__export` getters), not behaviour worth a trace step.
        if (node.type === 'ArrowFunctionExpression' && body.type === 'Identifier' && (node.params?.length ?? 0) === 0) return;
        if (node.kind === 'get' || node.kind === 'set' || node.kind === 'constructor') return;
        if (body.type === 'BlockStatement' && redeclaresOwnBinding(node)) return;
        // A decorated method starts at its first decorator; the function itself starts at its key.
        const at = (node.decorators?.length && node.key ? node.key : node).loc.start;
        const line = this.mapLine?.(at.line, at.column) ?? at.line;
        const arrow = node.type === 'ArrowFunctionExpression';
        const { names, values } = paramInfo((node.params ?? []) as AstNode[]);
        const head = `${JSON.stringify(name)},${line},${JSON.stringify(names)},${arrow ? `[${values.join(',')}]` : 'arguments'},${node.async ? 'async ' : ''}() => `;
        if (body.type === 'BlockStatement') {
            const directives = (body.directives ?? []) as AstNode[];
            const lastDirective = directives[directives.length - 1];
            const openAt = lastDirective ? lastDirective.end : body.start + 1;
            const lead = lastDirective ? this.terminator(lastDirective.end) : '';
            this.insertions.push({ pos: openAt, text: `${lead}return ${TRACE_BINDER}(${head}{` }, { pos: body.end, text: ');}' });
        } else {
            this.insertions.push({ pos: body.start, text: `${TRACE_BINDER}(${head}(` }, { pos: body.end, text: '))' });
        }
        this.functions++;
    }

    private classMember(member: AstNode, cls: string | undefined, klass: AstNode): void {
        if (member.type === 'ClassMethod' || member.type === 'ClassPrivateMethod') {
            for (const d of member.decorators ?? []) this.visit(d, member, undefined);
            if (member.computed) this.visit(member.key, member, undefined);
            const key = keyName(member.key, member.computed);
            this.fn(member, member.kind === 'method' && key ? (cls ? `${cls}.${key}` : key) : undefined);
            return;
        }
        if ((member.type === 'ClassProperty' || member.type === 'ClassPrivateProperty' || member.type === 'ClassAccessorProperty') && member.value
            && (member.value.type === 'ArrowFunctionExpression' || member.value.type === 'FunctionExpression')) {
            for (const d of member.decorators ?? []) this.visit(d, member, undefined);
            if (member.computed) this.visit(member.key, member, undefined);
            const key = keyName(member.key, member.computed);
            this.fn(member.value, key ? (cls ? `${cls}.${key}` : key) : undefined);
            return;
        }
        this.visit(member, klass, undefined);
    }

    private klass(node: AstNode, parent: AstNode | undefined): void {
        if (node.declare) return;
        const cls: string | undefined = node.id?.name ?? (parent?.type === 'VariableDeclarator' && parent.id?.type === 'Identifier' ? parent.id.name : undefined);
        for (const d of node.decorators ?? []) this.visit(d, node, undefined);
        if (node.superClass) this.visit(node.superClass, node, undefined);
        for (const member of node.body?.body ?? []) this.classMember(member as AstNode, cls, node);
    }

    visit(value: unknown, parent: AstNode | undefined, _key: string | undefined): void {
        if (Array.isArray(value)) {
            for (const item of value) this.visit(item, parent, undefined);
            return;
        }
        if (!isNode(value)) return;
        const node = value;
        if (node.declare) return;
        if (node.type.startsWith('TS') && !TS_CODE_NODES.has(node.type)) return;
        if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
            this.klass(node, parent);
            return;
        }
        if (FUNCTION_TYPES.has(node.type)) {
            if (node.type === 'FunctionDeclaration') {
                this.fn(node, node.id?.name);
            } else if (node.type === 'ObjectMethod') {
                this.fn(node, node.kind === 'method' ? keyName(node.key, node.computed) : undefined);
            } else if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
                this.fn(node, this.inferredName(node, parent) ?? node.id?.name);
            } else {
                this.fn(node, undefined); // a method outside a class body: not named
            }
            return;
        }
        for (const key of Object.keys(node)) {
            if (SKIP_KEYS.has(key)) continue;
            this.visit(node[key], node, key);
        }
    }
}

/** Where the per-file binder goes: after a `#!` line and the directive prologue, before anything else. */
function prefixPosition(ast: AstNode, code: string): { pos: number; lead: string } | undefined {
    const program = ast.program as AstNode;
    const directives = (program.directives ?? []) as AstNode[];
    const last = directives[directives.length - 1];
    // A directive without its `;` must get one before the binder, or `'use strict'\nfunction __bfT…` is a syntax error.
    if (last) return { pos: last.end, lead: code[last.end - 1] === ';' ? '' : ';' };
    const interpreter = program.interpreter as AstNode | null | undefined;
    if (interpreter) {
        const newline = code.indexOf('\n', interpreter.end);
        return newline < 0 ? undefined : { pos: newline + 1, lead: '' };
    }
    return { pos: 0, lead: '' };
}

/**
 * The module's source with its named functions routed through the recorder; null when it is left untouched
 * (it does not parse, it holds nothing to instrument, or it already is instrumented).
 */
export function instrumentSource(code: string, opts: InstrumentOptions): InstrumentResult | null {
    if (code.includes(`function ${TRACE_BINDER}(`)) return null;
    const ast = parseModule(code, opts.file);
    if (!ast) return null;
    const prefix = prefixPosition(ast, code);
    if (prefix === undefined) return null;
    const instrumenter = new Instrumenter(opts.mapLine, code);
    instrumenter.visit(ast.program, undefined, undefined);
    if (instrumenter.functions === 0) return null;
    const binder = `function ${TRACE_BINDER}(n,l,p,a,f){var b=${TRACE_BINDER}.b||(${TRACE_BINDER}.b=globalThis.__bfTraceFor?.(${JSON.stringify(opts.file)}));return b?b(n,l,p,a,f):f()}`;
    const edits = [{ pos: prefix.pos, text: `${prefix.lead}${binder}` },...instrumenter.insertions]
        .map((edit, index) => ({ ...edit, index }))
        .sort((x, y) => x.pos - y.pos || x.index - y.index);
    let out = '';
    let last = 0;
    for (const edit of edits) {
        out += code.slice(last, edit.pos) + edit.text;
        last = edit.pos;
    }
    out += code.slice(last);
    return { code: out, functions: instrumenter.functions };
}
