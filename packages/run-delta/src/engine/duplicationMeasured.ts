/**
 * engine/duplicationMeasured.ts — what the duplicates analyzer's `ok` rows say about their own measurement (languages measured,
 * languages it could not measure, files measured in part), and the summary-line notes that say it. Never silent: a JS/TS-only
 * host says no port was bound, a language every file of which failed is named, and a partly measured touched file is named.
 */

import { JS_LANGUAGE, languageLabel } from '@builderforce/code/duplicates';
import type { MeasuredBy, PartlyMeasuredFile } from '../contract.js';
import type { DuplicationCounts } from './duplication.js';
import { sessionPath } from './findingFacts.js';

export type DuplicationMeasurement = Pick<DuplicationCounts, 'measured' | 'languages' | 'syntaxBound' | 'unmeasuredLanguages' | 'partialFiles'>;

/**
 * Whether a row's claim of `language` proves a file of it was measured. A row with the port bound claims only measured languages;
 * an unbound row's `['js']` is the host's floor (named even when the side has no JS/TS file), so it proves nothing.
 */
const proves = (row: MeasuredBy, language: string): boolean => row.syntaxBound === true || language !== JS_LANGUAGE;

/**
 * What the duplicates analyzer's `ok` rows (one per side, or one for both) say together: each list is their union, first seen
 * first. A language unmeasured on one side is dropped only when the other side PROVES it measured a file of it, so a real "JS/TS
 * not measured" is never hidden behind an unbound row's floor; a language left unmeasured is not also named measured.
 */
export function measurementOf(rows: readonly MeasuredBy[]): DuplicationMeasurement {
    const out: DuplicationMeasurement = { measured: rows.length > 0 };
    if (rows.some((m) => m.syntaxBound)) out.syntaxBound = true;
    const proven = new Set(rows.flatMap((m) => (m.languages ?? []).filter((l) => proves(m, l))));
    const unmeasured = [...new Set(rows.flatMap((m) => m.unmeasuredLanguages ?? []))].filter((l) => !proven.has(l));
    if (unmeasured.length > 0) out.unmeasuredLanguages = unmeasured;
    const said = rows.filter((m) => m.languages !== undefined);
    if (said.length > 0) out.languages = [...new Set(said.flatMap((m) => m.languages!))].filter((l) => !unmeasured.includes(l));
    const partial = new Map<string, PartlyMeasuredFile>();
    for (const f of rows.flatMap((m) => m.partialFiles ?? [])) if (!partial.has(f.path)) partial.set(f.path, f);
    if (partial.size > 0) out.partialFiles = [...partial.values()];
    return out;
}

/** The partly measured files inside the touched scope (by session path); empty without a scope or without partial files. */
export function partialInScopeOf(partialFiles: readonly PartlyMeasuredFile[] | undefined, wanted: ReadonlySet<string> | undefined): string[] {
    if (!wanted || !partialFiles) return [];
    return partialFiles.map((f) => f.path).filter((p) => wanted.has(sessionPath(p)));
}

/**
 * The languages a measurement covered (each had a measured file), never silent: JS/TS alone from a host that bound no tree-sitter
 * port says so, and "none" says why (no port, every file unmeasured, or no candidate file). Empty without a list.
 */
function languagesNote(c: DuplicationCounts): string {
    const languages = c.languages;
    if (!languages) return '';
    const bound = c.syntaxBound === true;
    if (!bound && languages.length === 1 && languages[0] === JS_LANGUAGE) return ' Languages measured: JS/TS only (no tree-sitter port bound).';
    if (languages.length > 0) return ` Languages measured: ${languages.map(languageLabel).join(', ')}.`;
    if (!bound) return ' Languages measured: none (no tree-sitter port bound).';
    // Files were there, and every one went unmeasured: the "Not measured" note that follows names them.
    if (c.unmeasuredLanguages && c.unmeasuredLanguages.length > 0) return ' Languages measured: none.';
    return ' Languages measured: none (no candidate file).';
}

/** The summary line's measurement notes: languages, languages not measured, files measured in part (and those in the touched scope). */
export function measurementNotes(c: DuplicationCounts): string {
    return languagesNote(c)
        + (c.unmeasuredLanguages && c.unmeasuredLanguages.length > 0
            ? ` Not measured: ${c.unmeasuredLanguages.map(languageLabel).join(', ')} (parse failed or grammar did not load).`
            : '')
        + (c.partialFiles && c.partialFiles.length > 0 ? ` Partly measured: ${c.partialFiles.length} file(s).` : '')
        + (c.partialInScope && c.partialInScope.length > 0 ? ` Partly measured in scope: ${c.partialInScope.join(', ')}.` : '');
}
