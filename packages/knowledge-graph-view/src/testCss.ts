/**
 * Reads a stylesheet's rules for tests that guard layout (jsdom does none). Pure text in, rules out, so the web canvas's
 * stylesheet tests use it too. Not a test file and not exported from the package.
 */

export interface CssRule {
    /** The selector list, one entry per comma outside brackets. */
    selectors: string[];
    /** The rule's own declarations, with no space round `:`, `;` and `,`. */
    body: string;
    /** What the rule is nested in, outermost first: at-rules and parent selectors. */
    within: string[];
}

const squeeze = (text: string) => text.replace(/\s+/g, ' ').trim();
const compact = (text: string) => squeeze(text).replace(/ ?([:;,]) ?/g, '$1');

/** `a, b:is(c, d)` as `['a', 'b:is(c, d)']`. */
function selectorList(prelude: string): string[] {
    const list: string[] = [];
    let depth = 0, from = 0;
    for (let i = 0; i < prelude.length; i += 1) {
        if (prelude[i] === '(') depth += 1;
        else if (prelude[i] === ')') depth -= 1;
        else if (prelude[i] === ',' && depth === 0) { list.push(prelude.slice(from, i).trim()); from = i + 1; }
    }
    return [...list, prelude.slice(from).trim()];
}

/** Every style rule of a stylesheet, those inside at-rules and nested in another rule included. */
export function cssRules(css: string): CssRule[] {
    const rules: CssRule[] = [];
    const open: Array<{ prelude: string; body: string }> = [];
    let text = '';
    for (const char of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
        if (char === '{') {
            // What stands before the last `;` is the open rule's own declarations; the rest is the new rule's selector.
            const cut = text.lastIndexOf(';') + 1;
            const parent = open.at(-1);
            if (parent) parent.body += text.slice(0, cut);
            open.push({ prelude: squeeze(text.slice(cut)), body: '' });
            text = '';
        } else if (char === '}') {
            const closed = open.pop();
            if (!closed) throw new Error('unbalanced } in the stylesheet');
            if (!closed.prelude.startsWith('@')) {
                rules.push({ selectors: selectorList(closed.prelude), body: compact(closed.body + text), within: open.map((o) => o.prelude) });
            }
            text = '';
        } else text += char;
    }
    if (open.length) throw new Error(`unclosed ${open.at(-1)!.prelude}`);
    return rules;
}

/** The declarations of the top-level rules (in no at-rule or other rule) whose selector list holds exactly `selector`; '' when there are none. */
export function baseDeclarations(css: string, selector: string): string {
    return cssRules(css).filter((rule) => rule.within.length === 0 && rule.selectors.includes(selector)).map((rule) => rule.body).join(';');
}

/** The declarations of the rules inside `media` (its exact prelude) whose selector list holds exactly `selector`; '' when there are none. */
export function mediaDeclarations(css: string, media: string, selector: string): string {
    return cssRules(css).filter((rule) => rule.within.includes(media) && rule.selectors.includes(selector)).map((rule) => rule.body).join(';');
}
