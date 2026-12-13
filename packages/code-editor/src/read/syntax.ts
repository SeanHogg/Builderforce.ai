/**
 * A syntax-LIGHT tokenizer (comments, strings, numbers, keywords; no grammar, no dependency), carrying a block comment
 * across lines. The read mode colours tokens with theme tones, so there is no highlighter bundle to ship to a webview.
 */

export type TokenKind = 'plain' | 'comment' | 'string' | 'number' | 'keyword';
export interface Token { text: string; kind: TokenKind }

const KEYWORDS = new Set([
    'abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'def', 'default', 'delete', 'do',
    'elif', 'else', 'enum', 'export', 'extends', 'false', 'final', 'finally', 'fn', 'for', 'from', 'func', 'function', 'if',
    'impl', 'implements', 'import', 'in', 'instanceof', 'interface', 'let', 'match', 'mut', 'new', 'nil', 'null', 'private',
    'protected', 'pub', 'public', 'readonly', 'return', 'self', 'static', 'struct', 'super', 'switch', 'this', 'throw', 'trait',
    'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);

/** Whether `word` is one of the reader's keywords (the one set, so a host that decides what a name may drill to agrees with what is coloured). */
export const isKeyword = (word: string): boolean => KEYWORDS.has(word);

// One pass per line: a block comment's end, a line comment, a string, a number, a word, or one other character.
const TOKEN = /(\/\/.*$|#(?![{[]).*$)|(\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d_.xXa-fA-F]*\b)|([A-Za-z_$][\w$]*)|(\s+|.)/g;

/** Each line's tokens; a `/* … *\/` comment left open runs on into the next lines. */
export function syntaxLight(lines: readonly string[]): Token[][] {
    let inBlock = false;
    return lines.map((line) => {
        const out: Token[] = [];
        let rest = line;
        if (inBlock) {
            const end = rest.indexOf('*/');
            if (end < 0) return [{ text: line, kind: 'comment' }];
            out.push({ text: rest.slice(0, end + 2), kind: 'comment' });
            rest = rest.slice(end + 2);
            inBlock = false;
        }
        for (const m of rest.matchAll(TOKEN)) {
            const [text, lineComment, block, str, num, word] = m;
            if (lineComment) out.push({ text, kind: 'comment' });
            else if (block) { out.push({ text, kind: 'comment' }); if (!block.endsWith('*/') || block.length < 4) inBlock = true; }
            else if (str) out.push({ text, kind: 'string' });
            else if (num) out.push({ text, kind: 'number' });
            else if (word) out.push({ text, kind: KEYWORDS.has(word) ? 'keyword' : 'plain' });
            else {
                const last = out[out.length - 1];
                if (last && last.kind === 'plain') last.text += text; else out.push({ text, kind: 'plain' });
            }
        }
        return out;
    });
}
