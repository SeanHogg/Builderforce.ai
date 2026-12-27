/**
 * rules/support/functions.ts — every function body and brace block of one JS/TS source, from ONE bracket-stack
 * pass over masked text (shared by the taint scan and the loop rules).
 *
 * A bracket the masking left behind (a regex body in taint's `live` text) does not lose a body: a `}` closes the
 * nearest `{`, and a `)` or `]` with no opener inside its own block is skipped.
 */

export interface Span {
    from: number;
    to: number;
}

/** A brace block, or a function's body, and where the text that binds names for it is (when it was read). */
export interface Block extends Span {
    /** A function's parameters, or what a `catch` binds. */
    params?: Span;
}

interface Frame {
    open: number;
    opener: string;
    /** An arrow's expression body: it ends at `,`, `;` or the closer of the bracket around it. */
    expression: boolean;
    /** The body this frame is, when it is a function's. */
    body?: Block;
    /** What the block binds, when it is a `catch`. */
    caught?: Span;
    /** The last paren closed directly inside it: the parameter list of a function that starts next. */
    paren?: Span;
}

/** Longest return type read between a parameter list and its body. */
const MAX_RETURN_TYPE = 400;
/**
 * Between a parameter list and its body: nothing, or a return type. The `:` of `case f(x):` is no return type: a
 * reserved word that starts a statement (`: try {`) or a label (`: outer: {`) follows it.
 */
const RETURN_TYPE = /^\s*(?::\s*(?!(?:try|do|case|return|throw|const|let|var|class|yield|await)(?![\w$])|[\w$]+\s*:)[\w$][^;{}=]*)?$/;
/** Most brackets left open inside a block that a `)` or `]` looks past for its own opener (bounds the work per closer). */
const MAX_STRAY = 64;
/** What the pass stops at. */
const STRUCTURAL = /[()[\]{},;]|=>/g;
const OPENER: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

/** Whether the paren at `open` heads a statement (`if (…)`, `for (…)`) rather than a call, a function or a method. */
export const isControlHead = (bare: string, open: number): boolean =>
    /(?<![\w$.])(?:if|for|while|switch|catch|with|await)\s*$/.test(bare.slice(Math.max(0, open - 20), Math.max(0, open)));

const inside = (paren: Span): Span => ({ from: paren.from + 1, to: paren.to - 1 });

/** The parameter list ending just before `at`, when `paren` is one. */
function paramsBefore(bare: string, paren: Span | undefined, at: number): Span | undefined {
    if (!paren || at - paren.to > MAX_RETURN_TYPE || !RETURN_TYPE.test(bare.slice(paren.to, at))) return undefined;
    return isControlHead(bare, paren.from) ? undefined : inside(paren);
}

/** What the block opening at `at` binds, when it is a `catch (…)`. */
const caughtBefore = (bare: string, paren: Span | undefined, at: number): Span | undefined =>
    (paren && at - paren.to < 40 && bare.slice(paren.to, at).trim() === ''
        && /(?<![\w$.])catch\s*$/.test(bare.slice(Math.max(0, paren.from - 20), paren.from)) ? inside(paren) : undefined);

/**
 * Every function body, `=>` or `(…) {` (an expression body ends at `,`, `;` or its closer); `blocks` is filled
 * with every brace span on the way.
 */
export function arrowBodies(bare: string, blocks: Block[] = []): Block[] {
    const out: Block[] = [];
    const stack: Frame[] = [{ open: -1, opener: '', expression: false }];
    let arrow: { at: number; params?: Span } | undefined;
    let braces = 0;
    const top = (): Frame => stack[stack.length - 1]!;
    const endExpressions = (to: number): void => {
        while (top().expression) out.push({ ...stack.pop()!.body!, to });
    };
    /** Closes the frame a closer ends, and what was left open inside it; undefined when none fits. */
    const close = (opener: string, at: number): Frame | undefined => {
        const floor = opener === '{' ? (braces > 0 ? 0 : stack.length) : Math.max(0, stack.length - 1 - MAX_STRAY);
        let k = stack.length - 1;
        while (k > floor && stack[k]!.opener !== opener) {
            if (stack[k]!.opener === '{') return undefined;
            k--;
        }
        if (k <= floor) return undefined;
        if (opener === '{') braces--;
        for (const left of stack.splice(k + 1)) if (left.expression) out.push({ ...left.body!, to: at });
        return stack.pop();
    };
    STRUCTURAL.lastIndex = 0;
    for (let found = STRUCTURAL.exec(bare); found; found = STRUCTURAL.exec(bare)) {
        const i = found.index, ch = found[0][0]!;
        if (ch === '(' || ch === '[') stack.push({ open: i, opener: ch, expression: false });
        else if (ch === '{') {
            braces++;
            const isArrow = arrow?.at === i, paren = top().paren;
            const params = isArrow ? arrow!.params : paramsBefore(bare, paren, i);
            const caught = params ? undefined : caughtBefore(bare, paren, i);
            stack.push({
                open: i, opener: ch, expression: false, ...(caught ? { caught } : {}),
                ...(isArrow || params ? { body: { from: i, to: i, ...(params ? { params } : {}) } } : {}),
            });
        } else if (ch === ')' || ch === ']' || ch === '}') {
            endExpressions(i);
            const frame = close(OPENER[ch]!, i);
            if (!frame) continue;
            if (frame.body) out.push({ ...frame.body, to: i + 1 });
            if (ch === '}') blocks.push({ from: frame.open, to: i + 1, ...(frame.caught ? { params: frame.caught } : {}) });
            if (ch === ')') top().paren = { from: frame.open, to: i + 1 };
        } else if (ch === ',' || ch === ';') endExpressions(i);
        else { // `=>`
            const name = /[A-Za-z_$][\w$]*\s*$/.exec(bare.slice(Math.max(0, i - 80), i));
            const params = paramsBefore(bare, top().paren, i) ?? (name ? { from: i - name[0].length, to: i } : undefined);
            let body = i + 2;
            while (body < bare.length && /\s/.test(bare[body]!)) body++;
            if (bare[body] === '{') arrow = { at: body, ...(params ? { params } : {}) };
            else stack.push({ open: body, opener: '=>', expression: true, body: { from: body, to: body, ...(params ? { params } : {}) } });
            STRUCTURAL.lastIndex = body;
        }
    }
    endExpressions(bare.length);
    return out;
}
