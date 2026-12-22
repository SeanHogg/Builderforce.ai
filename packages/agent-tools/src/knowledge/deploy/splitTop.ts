/** Splits at top-level `sep` (outside strings and brackets). */
export function splitTop(body: string, sep: string): string[] {
    const parts: string[] = [];
    let depth = 0, quote = '', start = 0;
    for (let i = 0; i < body.length; i += 1) {
        const c = body[i]!;
        if (quote) { if (c === '\\' && quote === '"') i += 1; else if (c === quote) quote = ''; continue; }
        if (c === '"' || c === "'") quote = c;
        else if (c === '[' || c === '{') depth += 1;
        else if (c === ']' || c === '}') depth -= 1;
        else if (c === sep && depth === 0) { parts.push(body.slice(start, i)); start = i + 1; }
    }
    parts.push(body.slice(start));
    return parts.map((p) => p.trim()).filter((p) => p !== '');
}
