/** What code is expected to do, as its tests name it (BDD specification-by-example). Pure. */

const QUOTED = String.raw`(['"\x60])((?:\\.|(?!\1)[^\\\n])+)\1`;
const BLOCK = String.raw`(?<![.\w])(?:describe|it|test|context)`;
const PLAIN = new RegExp(String.raw`${BLOCK}(?:\.(?:only|skip|concurrent|todo))*\s*\(\s*${QUOTED}`, 'g');
/** `it.each(table)('title', …)` and the tagged-template table form. */
const EACH = new RegExp(String.raw`${BLOCK}(?:\.\w+)*\.each\b[\s\S]{0,600}?[)\x60]\s*\(\s*${QUOTED}`, 'g');
const PYTEST = /^[ \t]*(?:async[ \t]+)?def[ \t]+test_(\w+)/gm;

export function testTitles(text: string, path: string): string[] {
    if (/\.py$/i.test(path)) return [...text.matchAll(PYTEST)].map((m) => m[1]!.replace(/_+/g, ' ').trim()).filter(Boolean);
    return [...text.matchAll(PLAIN), ...text.matchAll(EACH)].sort((a, b) => a.index - b.index).map((m) => m[2]!);
}
