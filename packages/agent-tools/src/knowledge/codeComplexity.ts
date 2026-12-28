/**
 * knowledge/codeComplexity.ts — deterministic cyclomatic complexity per function, from
 * source text (PRD 38, Option B+ Contract 1: the `complexity` / `maxComplexity` badges).
 *
 * A function scores 1 plus its decision points: `if` (an `else if` is one `if`), `for`,
 * `while`, `case`, `catch`, `&&`, `||`, `??` and the ternary `?`. Strings and comments are
 * masked first ({@link maskSource}); a nested function's decisions belong to the nested
 * function, not its parent. The file's `complexity` is the sum over its functions (plus any
 * module-level decision points), `maxComplexity` the worst function.
 *
 * Function bodies are found per family: brace languages by their function keyword / method
 * shape and brace matching, Python by indentation. A family without a rule (Ruby, …) is
 * scored as one unit. Decision points are attributed to the innermost function in ONE sweep
 * over the sorted ranges and positions: O(R log R + D). No pattern here nests quantifiers,
 * so a hostile file cannot make a scan blow up. Heuristic in shape, deterministic in output.
 * Pure.
 */

import { codeLanguageOf, maskSource } from '@builderforce/code/parse';

export interface ComplexityResult {
    /** Sum of every function's score (plus module-level decision points). */
    total: number;
    /** The worst function's score. */
    max: number;
    /** Functions found. */
    functions: number;
}

interface Range { start: number; end: number; }
interface Opener extends Range { typed?: boolean; }

interface FamilyRule {
    /** Decision tokens; matched globally on masked text. */
    decisions: RegExp;
    /** Finds the brace-bodied functions of a masked source (each range starts just after its `{`). */
    braces?(masked: string): Opener[];
    /** Indentation-bodied functions (Python). */
    indented?: boolean;
}

const NOT_FUNCTION_NAMES = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'with', 'else', 'do', 'try', 'new', 'await', 'typeof', 'super']);
/** `?` is a ternary unless it is `?.`, `??`, an optional marker (`a?:`, `a?,`, `a?)`, `a?=`) or an optional method (`foo?():`). */
const TERNARY = String.raw`\?(?![.:,)=]|\(\s*\)\s*:)`;
const JS_DECISIONS = new RegExp(String.raw`\b(?:if|for|while|case|catch)\b|&&|\|\||\?\?|${TERNARY}`, 'g');
const OO_DECISIONS = new RegExp(String.raw`\b(?:if|for|foreach|while|case|catch)\b|&&|\|\||\?\?|${TERNARY}`, 'g');
const MAX_PARAM_SCAN = 4_000;

/** For every `{`, the index of its `}` (the text length when unclosed): one stack pass, so closing N ranges is O(n), not O(N·n). */
export function braceMatches(masked: string): Map<number, number> {
    const closes = new Map<number, number>();
    const open: number[] = [];
    for (let i = 0; i < masked.length; i++) {
        const ch = masked[i];
        if (ch === '{') open.push(i);
        else if (ch === '}' && open.length > 0) closes.set(open.pop()!, i);
    }
    for (const i of open) closes.set(i, masked.length);
    return closes;
}

/** The index just after the `)` that balances the `(` at `open`, or -1 (bounded). */
export function afterParens(masked: string, open: number): number {
    let depth = 0;
    const stop = Math.min(masked.length, open + MAX_PARAM_SCAN);
    for (let i = open; i < stop; i++) {
        const ch = masked[i];
        if (ch === '(') depth++;
        else if (ch === ')' && --depth === 0) return i + 1;
    }
    return -1;
}

/** What may sit between `)` and the body `{`: a return type / `throws` list — no braces, parens, `;` or `=`. */
const BEFORE_BODY = /\s*(?::[^{;=()]*|throws[^{;=()]*)?\{/y;

/** Heads of `name(`, found by one linear regex; the body is located by paren balancing. */
const CALL_HEAD = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)(?:\s*<[^<>()]*>)?\s*\(/g;
const FUNCTION_HEAD = /\bfunction\b\s*\*?\s*(?:[A-Za-z_$][\w$]*)?(?:\s*<[^<>()]*>)?\s*\(/g;

function parenBodies(masked: string, head: RegExp, skipKeywords: boolean): Opener[] {
    const out: Opener[] = [];
    for (const m of masked.matchAll(head)) {
        if (skipKeywords && m[1] !== undefined && NOT_FUNCTION_NAMES.has(m[1])) continue;
        const open = m.index! + m[0].length - 1;
        const close = afterParens(masked, open);
        if (close < 0) continue;
        BEFORE_BODY.lastIndex = close;
        const body = BEFORE_BODY.exec(masked);
        if (body) out.push({ start: close + body[0].length, end: -1, typed: /[:<|&]\s*\{$/.test(body[0]) });
    }
    return out;
}

function patternBodies(masked: string, re: RegExp): Range[] {
    return [...masked.matchAll(re)].map((m) => ({ start: m.index! + m[0].length, end: -1 }));
}

const jsBodies = (masked: string): Range[] => [
    ...parenBodies(masked, FUNCTION_HEAD, false),
    ...parenBodies(masked, CALL_HEAD, true),
    ...patternBodies(masked, /=>\s*\{/g),
];
const ooBodies = (masked: string): Range[] => [...parenBodies(masked, CALL_HEAD, true), ...patternBodies(masked, /->\s*\{/g)];
const braceFnBodies = (masked: string): Range[] => patternBodies(masked, /\b(?:func|fn|function)\b[^{;]*\{/g);

const RULES: Record<string, FamilyRule> = {
    js: { decisions: JS_DECISIONS, braces: jsBodies },
    oo: { decisions: OO_DECISIONS, braces: ooBodies },
    go: { decisions: /\b(?:if|for|case)\b|&&|\|\|/g, braces: braceFnBodies },
    rust: { decisions: /\b(?:if|for|while|loop)\b|&&|\|\|/g, braces: braceFnBodies },
    python: { decisions: /\b(?:if|elif|for|while|except|case)\b|\band\b|\bor\b/g, indented: true },
    ruby: { decisions: /\b(?:if|elsif|unless|while|until|for|when|rescue)\b|&&|\|\||\band\b|\bor\b/g },
    shell: { decisions: /\b(?:if|elif|for|while|until|case)\b|&&|\|\|/g },
    powershell: {
        decisions: /\b(?:if|elseif|foreach|for|while|switch|catch|trap)\b|(?<![\w-])-(?:and|or)\b|&&|\|\|/gi,
        braces: braceFnBodies,
    },
};

/** Close each opener's range and drop duplicates (two heads can name the same `{`). */
function closeRanges(masked: string, openers: Opener[]): Range[] {
    const closes = braceMatches(masked);
    const byStart = new Map<number, Range>();
    // A TypeScript return type can itself be a braced object, including Promise<{...}>.
    // Skip that balanced type only if a second body follows it immediately.
    const afterType = /[\s>]*\{/y;
    for (const r of openers) {
        let start = r.start;
        if (r.typed) {
            afterType.lastIndex = (closes.get(start - 1) ?? masked.length) + 1;
            if (afterType.test(masked)) start = afterType.lastIndex;
        }
        if (!byStart.has(start)) byStart.set(start, { start, end: closes.get(start - 1) ?? masked.length });
    }
    return [...byStart.values()];
}

/** End each Python body on the next nonblank line at the same or lower
 * indentation. Each nested definition enters and leaves the stack once. */
function pythonRanges(masked: string): Range[] {
    const ranges: Range[] = [];
    const open: Array<{ indent: number; range: Range }> = [];
    let offset = 0;
    for (const line of masked.split('\n')) {
        const start = offset;
        offset += line.length + 1;
        const indent = line.search(/\S/);
        if (indent < 0) continue;
        while (open.length && open[open.length - 1]!.indent >= indent) open.pop()!.range.end = start;
        if (/^[ \t]*(?:async\s+)?def\s+\w+\s*\(/.test(line)) {
            const range = { start, end: masked.length };
            ranges.push(range);
            open.push({ indent, range });
        }
    }
    return ranges;
}

/** Attribute each decision to the innermost open body. Count module decisions
 * only in the total. Iterate matches directly so large files need neither an
 * array of token offsets nor one call argument per function. */
function scoreRanges(ranges: Range[], masked: string, decisions: RegExp): Analysis {
    if (!ranges.length) return fileScore(masked, decisions);
    const order = ranges.sort((a, b) => a.start - b.start);
    const stack: Array<{ end: number; score: number; start: number }> = [];
    let next = 0, total = order.length;
    let max = 1, start = order[0]!.start;
    for (const match of masked.matchAll(decisions)) {
        const pos = match.index!;
        total++;
        while (stack.length && stack[stack.length - 1]!.end <= pos) stack.pop();
        while (next < order.length && order[next]!.start <= pos) {
            const entering = order[next++]!;
            if (entering.end > pos) stack.push({ start: entering.start, end: entering.end, score: 1 });
        }
        const body = stack[stack.length - 1];
        if (!body) continue;
        body.score++;
        if (body.score > max) {
            max = body.score;
            start = body.start;
        }
    }
    return { total, max, functions: order.length, start };
}

interface Analysis extends ComplexityResult { start: number }

/** With no identified bodies, a decision-bearing file counts as one unit. */
function fileScore(masked: string, decisions: RegExp): Analysis {
    let count = 0;
    for (const _ of masked.matchAll(decisions)) count++;
    const functions = count ? 1 : 0;
    return { total: count + functions, max: count + functions, functions, start: 0 };
}

/** Share the lexical pass with the other file badges. A regex can contain
 * unmatched braces, decision words and question marks that aren't code. */
export function complexitySource(text: string, language?: string) {
    const { code, bare, regexes } = maskSource(text, language, { regexes: language === 'js' });
    if (!regexes?.length) return { code, bare, structural: bare };
    const chunks: string[] = [];
    let from = 0;
    for (const [start, end] of regexes) {
        chunks.push(bare.slice(from, start), ' '.repeat(end - start));
        from = end;
    }
    chunks.push(bare.slice(from));
    return { code, bare, structural: chunks.join('') };
}

function analyze(path: string, text: string, bare?: string): Analysis {
    const language = codeLanguageOf(path);
    const rule = language ? RULES[language] : undefined;
    if (!language || !rule) return { total: 0, max: 0, functions: 0, start: 0 };
    const masked = bare ?? complexitySource(text, language).structural;
    const ranges = rule.indented ? pythonRanges(masked) : rule.braces ? closeRanges(masked, rule.braces(masked)) : [];
    return scoreRanges(ranges, masked, rule.decisions);
}

/** Pass the structural text from {@link complexitySource} to reuse a lexical pass. */
export function cyclomaticComplexity(path: string, text: string, bare?: string): ComplexityResult {
    const { total, max, functions } = analyze(path, text, bare);
    return { total, max, functions };
}

/** One-based opening line of a highest-scoring body. Whole-file scores start on line one. */
export function complexityReport(path: string, text: string): ComplexityResult & { line: number | null } {
    const { total, max, functions, start } = analyze(path, text);
    let line = 1;
    for (let i = 0; i < start; i++) if (text[i] === '\n') line++;
    return { total, max, functions, line: functions ? line : null };
}
