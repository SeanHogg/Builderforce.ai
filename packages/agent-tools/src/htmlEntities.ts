/**
 * THE HTML/XML entity decoder: the document extractor (OOXML / ODF text runs) and the agent runtime's web_fetch
 * (tag-stripped HTML) both decode with it. Named entities match in any case (`&AMP;` as HTML5 reads it), `&nbsp;`
 * reads as a plain space, and `&amp;` is decoded LAST so `&amp;lt;` decodes to `&lt;`, never to `<`. A numeric
 * reference outside Unicode (or a surrogate) is U+FFFD, never a throw. No imports: runtime-agnostic.
 */

/** `&#NNN;` / `&#xHH;` with a code point outside Unicode (or a surrogate) is U+FFFD, never a throw. */
function codePoint(value: number): string {
    return Number.isInteger(value) && value >= 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
        ? String.fromCodePoint(value)
        : '�';
}

export function decodeEntities(value: string): string {
    return value
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
        .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => codePoint(Number.parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d: string) => codePoint(Number(d)))
        // Ampersand LAST, so "&amp;lt;" decodes to "&lt;" and not to "<".
        .replace(/&amp;/gi, '&');
}
