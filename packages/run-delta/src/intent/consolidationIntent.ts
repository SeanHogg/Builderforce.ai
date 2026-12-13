/**
 * intent/consolidationIntent.ts — is this run's task a consolidation (dedupe / refactor / merge copies into one)? Deterministic,
 * no LLM: a list of case-insensitive patterns (DATA) and a token scan for what the task names. On such a run the copies that
 * existed before the run ARE the task, so the fix turn must not call them "not yours to fix".
 *
 * Decision (documented): the bare word "refactor" counts, whatever follows it ("add a refactor button label" is a false
 * positive we accept: the cost is up to four extra measured rounds that end clean at once when nothing duplicates).
 * Patterns are simple (bounded gaps, no nested quantifiers), so they cannot backtrack catastrophically.
 */

export interface ConsolidationIntent {
    consolidation: boolean;
    /** Identifiers (backticked or quoted) and file-like tokens the task names; deduped, sorted. */
    named: string[];
}

/** The consolidation phrasings. Each is one linear-time pattern; add a phrasing by adding a row. */
export const CONSOLIDATION_PATTERNS: readonly RegExp[] = [
    /\bconsolidat(?:e|es|ed|ing|ion)\b/i,
    /\bde-?dup(?:e|es|ed|ing|licat(?:e|es|ed|ing|ion))\b/i,
    /\bduplicat(?:e|es|ed)\s{1,3}(?:implementation|implementations|code|function|functions|class|classes|logic)\b/i,
    /\bremove\s{1,3}(?:the\s{1,3}|all\s{1,3}|any\s{1,3})?(?:duplicates|duplicate|copies|copy)\b/i,
    /\brefactor(?:s|ed|ing)?\b/i,
    /\bmerge\b[^.\n]{0,60}\binto\s{1,3}(?:one|a\s{1,3}single|single)\b/i,
    /\bsingle\s{1,3}source\s{1,3}of\s{1,3}truth\b/i,
    /\bDRY\b/,
    /\bextract\s{1,3}(?:a\s{1,3}|the\s{1,3})?(?:shared|common)\b/i,
    /\bunif(?:y|ies|ied|ying)\b/i,
    /\bone\s{1,3}implementation\b/i,
];

const CODE_EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'cs', 'rb', 'php', 'swift', 'vue', 'svelte', 'json', 'css', 'scss'];
const BACKTICKED = /`([^`\n]{1,120})`/g;
const QUOTED = /["']([A-Za-z_$][\w$./-]{1,100})["']/g;
const WORD = /[^\s,;:()[\]{}<>"'`]{1,200}/g;
const MAX_NAMED = 40;

const isFileLike = (token: string): boolean => {
    if (token.includes('/')) return /[A-Za-z0-9_]/.test(token);
    const dot = token.lastIndexOf('.');
    return dot > 0 && CODE_EXTENSIONS.includes(token.slice(dot + 1).toLowerCase());
};

const trimmed = (token: string): string => token.replace(/^[.,;:!?]+|[.,;:!?]+$/g, '');

function namedIn(text: string): string[] {
    const out = new Set<string>();
    for (const m of text.matchAll(BACKTICKED)) out.add(m[1]!.trim());
    for (const m of text.matchAll(QUOTED)) out.add(m[1]!);
    for (const m of text.matchAll(WORD)) {
        const token = trimmed(m[0]);
        if (token && isFileLike(token)) out.add(token);
    }
    out.delete('');
    return [...out].sort().slice(0, MAX_NAMED);
}

export function consolidationIntent(text: string | undefined): ConsolidationIntent {
    if (!text) return { consolidation: false, named: [] };
    return { consolidation: CONSOLIDATION_PATTERNS.some((p) => p.test(text)), named: namedIn(text) };
}
