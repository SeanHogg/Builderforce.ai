/**
 * rules/support/files.ts — how text rules walk a {@link RuleInput}, scoped to ONE `computeRunDelta`
 * call (every memo hangs off the call's own `RuleInput` / `SideText` objects in a WeakMap, so nothing
 * outlives the call and no text is ever used as a cache key):
 *
 *  - {@link filePairs}: one pair per changed file (logical path, both sides as {@link TextView}s);
 *  - {@link TextView}: the side's text, its agent-tools `maskSource` copies (`code` = comments blanked,
 *    strings intact; `bare` = both blanked; `structure` = `bare` with regex bodies blanked too, for rules that
 *    match brackets; computed lazily, once), a linear line index, and a per-view memo;
 *  - {@link perInput}: a per-call memo for analyses several rules share (routes, exports, test facts);
 *  - {@link redact}: THE redaction every rule output passes through (`@builderforce/secret-redaction`).
 */

import { codeLanguageOf, escapeRegex, isShellPath, maskSource, type MaskedSource } from '@builderforce/code/parse';
import { isMeasuredCodePath, isTestPath } from '@builderforce/code/measure';
import type { RuleInput, SideText } from '../../contract.js';
import { redact } from '../../engine/redact.js';
import { lineOf, lineStarts } from '../../engine/text.js';

export { escapeRegex, isShellPath, redact };

export interface TextView {
    /** Logical (after-side) path: the anchor path. */
    readonly path: string;
    /** The path on this side (a renamed file's before side keeps its old path): the evidence path. */
    readonly sidePath: string;
    readonly text: string;
    readonly code: string;
    readonly bare: string;
    /** `bare` with the inside of each regex literal blanked: every bracket left in it is code. */
    readonly structure: string;
    isLineCommentAt(offset: number): boolean;
    lineAt(offset: number): number;
    /** Offsets where each line starts (shared by `text`, `code` and `bare`: masking keeps the line layout). Computed once. */
    lineStarts(): readonly number[];
    /** The line holding `offset`, cut from `source` (default the text; `code`/`bare` share its line layout). */
    lineText(offset: number, source?: string): string;
    memo<T>(key: string, compute: () => T): T;
}

/** `bare` with each regex literal's body spaced out, its two slashes and flags kept. */
function withoutRegexBodies({ bare, regexes = [] }: MaskedSource): string {
    const out: string[] = [];
    let at = 0;
    for (const [from, to] of regexes) {
        const close = bare.lastIndexOf('/', to - 1);
        out.push(bare.slice(at, from + 1), ' '.repeat(close - from - 1));
        at = close;
    }
    out.push(bare.slice(at));
    return out.join('');
}

class View implements TextView {
    private masks?: MaskedSource;
    private shape?: string;
    private starts?: number[];
    private readonly memos = new Map<string, unknown>();

    constructor(readonly path: string, readonly sidePath: string, readonly text: string) {}

    private get masked(): MaskedSource {
        return (this.masks ??= maskSource(this.text, codeLanguageOf(this.path), { lineComments: true, regexes: true }));
    }
    get code(): string { return this.masked.code; }
    get bare(): string { return this.masked.bare; }
    get structure(): string { return (this.shape ??= withoutRegexBodies(this.masked)); }
    isLineCommentAt(offset: number): boolean { return this.masked.lineComments?.has(offset) ?? false; }

    lineAt(offset: number): number {
        return lineOf(this.lineStarts(), offset);
    }

    lineStarts(): readonly number[] {
        return (this.starts ??= lineStarts(this.text));
    }

    lineText(offset: number, source: string = this.text): string {
        const starts = (this.starts ??= lineStarts(this.text));
        const line = lineOf(starts, offset);
        const end = line < starts.length ? starts[line]! - 1 : this.text.length;
        return source.slice(starts[line - 1]!, end);
    }

    memo<T>(key: string, compute: () => T): T {
        if (!this.memos.has(key)) this.memos.set(key, compute());
        return this.memos.get(key) as T;
    }
}

const views = new WeakMap<SideText, View>();

function viewOf(st: SideText | undefined, path: string): TextView | undefined {
    if (!st || st.text === undefined) return undefined;
    let v = views.get(st);
    if (!v || v.path !== path) {
        v = new View(path, st.path, st.text);
        views.set(st, v);
    }
    return v;
}

const inputs = new WeakMap<RuleInput, Map<string, unknown>>();

/** A memo scoped to one rule input (one `computeRunDelta` call). */
export function perInput<T>(input: RuleInput, key: string, compute: () => T): T {
    let m = inputs.get(input);
    if (!m) inputs.set(input, (m = new Map()));
    if (!m.has(key)) m.set(key, compute());
    return m.get(key) as T;
}

export interface FilePair {
    path: string;
    before?: TextView;
    after?: TextView;
}

/** Every changed file with at least one side, in path order (once per call). */
export function filePairs(input: RuleInput): FilePair[] {
    return perInput(input, 'filePairs', () => {
        const out: FilePair[] = [];
        for (const f of input.changed) {
            const before = viewOf(input.before.get(f.path), f.path), after = viewOf(input.after.get(f.path), f.path);
            if (before || after) out.push({ path: f.path, ...(before ? { before } : {}), ...(after ? { after } : {}) });
        }
        return out;
    });
}

export { isTestPath };
export const isSnapshotPath = (path: string): boolean => /\.snap$/.test(path) || /(^|\/)__snapshots__\//.test(path);
/** A source file (any language the symbol extractor or the shell masker knows), not docs. */
export const isCodePath = isMeasuredCodePath;
/** JS/TS family. */
export const isJsPath = (path: string): boolean => codeLanguageOf(path) === 'js';

/** A file the run changed that is code and not a test or snapshot: "the implementation". */
export function implChanged(input: RuleInput): boolean {
    return perInput(input, 'implChanged', () => filePairs(input)
        .some((p) => isCodePath(p.path) && !isTestPath(p.path) && !isSnapshotPath(p.path) && p.before?.text !== p.after?.text));
}

/** First item whose source offset is at least the supplied position. */
export function firstAtOrAfter(tags: readonly { offset: number }[], at: number): number {
    let lo = 0, hi = tags.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (tags[m]!.offset < at) lo = m + 1; else hi = m; }
    return lo;
}

const closing: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
const opening: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

function matchBracket(bare: string, at: number, step: 1 | -1): number {
    const [push, pop] = step === 1 ? [closing, opening] : [opening, closing];
    const stack: string[] = [];
    for (let i = at; i >= 0 && i < bare.length; i += step) {
        const ch = bare[i]!;
        if (push[ch]) stack.push(push[ch]!);
        else if (pop[ch]) {
            if (stack.pop() !== ch) return -1;
            if (stack.length === 0) return i;
        }
    }
    return -1;
}

/** The offset of the bracket matching the opener at `open` (`(`, `[`, `{`) in masked `bare` text; -1 if unclosed. */
export const matchClose = (bare: string, open: number): number => matchBracket(bare, open, 1);

/** The offset of the opener matching the closer at `close`, walking back; -1 if none. */
export const matchOpen = (bare: string, close: number): number => matchBracket(bare, close, -1);

/** Collapses whitespace runs and trims: the normalized form of a declaration or a line. */
export const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();
