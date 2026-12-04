/** The author's own description of a file or a definition: its doc comment's first sentence. Pure. */

export const MAX_SENTENCE_CHARS = 200;

const HASH_COMMENT_FILES = /\.(py|rb|sh|bash|ya?ml|toml|ps1)$|(^|\/)Dockerfile$/i;
const PYTHON = /\.py$/i;
const DIRECTIVE = /^(eslint|@ts-|prettier-|biome-|coding[:=]|-\*-)/i;

function firstSentence(lines: readonly string[]): string | undefined {
    const paragraph: string[] = [];
    for (const raw of lines) {
        const line = raw.trim();
        if (DIRECTIVE.test(line) || line.startsWith('@')) { if (paragraph.length) break; continue; }
        if (!line) { if (paragraph.length) break; continue; }
        paragraph.push(line);
    }
    const text = paragraph.join(' ');
    if (!text) return undefined;
    const sentence = /^[\s\S]*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
    return sentence.length > MAX_SENTENCE_CHARS ? `${sentence.slice(0, MAX_SENTENCE_CHARS - 1)}…` : sentence;
}

const unstar = (block: string): string[] =>
    block.replace(/^\s*\/\*+/, '').replace(/\*+\/\s*$/, '').split('\n').map((l) => l.replace(/^\s*\*+ ?/, ''));

/** The marker of a line comment in `path`'s language. */
const lineMarker = (path: string): RegExp => (HASH_COMMENT_FILES.test(path) ? /^\s*#(?!!) ?/ : /^\s*\/\/+ ?/);

/** The file header: a block comment, a line-comment run, or a Python module docstring. */
export function leadingDocComment(text: string, path: string): string | undefined {
    const source = text.replace(/^﻿/, '').replace(/^#!.*\n/, '').replace(/^(\s*(['"])use \w+\2;?)+/, '').replace(/^\s+/, '');
    if (source.startsWith('/*')) {
        const end = source.indexOf('*/');
        return end < 0 ? undefined : firstSentence(unstar(source.slice(0, end + 2)));
    }
    const marker = lineMarker(path);
    const lines = source.split(/\r?\n/);
    const run: string[] = [];
    for (const line of lines) {
        if (!marker.test(line)) break;
        run.push(line.replace(marker, ''));
    }
    const fromRun = firstSentence(run);
    if (fromRun || !PYTHON.test(path)) return fromRun;
    const docstring = /^("""|''')([\s\S]*?)\1/.exec(lines.slice(run.length).join('\n').replace(/^\s+/, ''));
    return docstring ? firstSentence(docstring[2]!.split('\n')) : undefined;
}

/** The comment directly above the definition at 1-based `line` (decorators between them are skipped). */
export function docCommentAbove(text: string, line: number): string | undefined {
    const lines = text.split(/\r?\n/);
    let i = Math.min(line - 2, lines.length - 1);
    while (i >= 0 && lines[i]!.trim().startsWith('@')) i--;
    if (i < 0) return undefined;
    if (lines[i]!.trim().endsWith('*/')) {
        let start = i;
        while (start > 0 && !lines[start]!.includes('/*')) start--;
        return firstSentence(unstar(lines.slice(start, i + 1).join('\n')));
    }
    const marker = /^\s*(\/\/+|#(?!!)) ?/;
    const run: string[] = [];
    for (; i >= 0 && marker.test(lines[i]!); i--) run.unshift(lines[i]!.replace(marker, ''));
    return firstSentence(run);
}
