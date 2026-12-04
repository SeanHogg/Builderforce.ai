/** The words a scope is written in (Evans' ubiquitous language), ranked by TF-IDF over identifier parts. Pure. */

const STOP_WORDS = new Set(['get', 'set', 'is', 'has', 'to', 'of', 'the', 'for', 'and', 'with', 'from', 'on', 'by', 'in', 'new', 'make', 'create', 'use', 'index', 'test']);
export const GLOSSARY_TERMS = 8;

/** camel, Pascal, snake, kebab and digit boundaries, lower-cased. */
export function splitIdentifier(name: string): string[] {
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d)/g, '$1 $2')
        .replace(/(\d)([A-Za-z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean)
        .map((part) => part.toLowerCase());
}

const isTerm = (t: string): boolean => t.length > 1 && !/^\d+$/.test(t) && !STOP_WORDS.has(t);

export function glossaryOf(scopeNames: readonly string[], allNames: readonly string[], k: number = GLOSSARY_TERMS): string[] {
    const df = new Map<string, number>();
    for (const name of allNames) for (const term of new Set(splitIdentifier(name))) df.set(term, (df.get(term) ?? 0) + 1);
    const tf = new Map<string, number>();
    for (const name of scopeNames) for (const term of splitIdentifier(name)) if (isTerm(term)) tf.set(term, (tf.get(term) ?? 0) + 1);
    const score = (term: string, count: number): number => count * (Math.log((1 + allNames.length) / (1 + (df.get(term) ?? 0))) + 1);
    return [...tf].map(([term, count]) => [term, score(term, count)] as const)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, k)
        .map(([term]) => term);
}
