/**
 * The header search's file rows (mockup `searchHits`, M:3276-3281): the graph search's hits, one row per file (a symbol
 * hit stands for its file), named by the file's name with its path as the hint, at most {@link MAX_FILE_HITS} (the
 * mockup's `files.slice(0, 7)`). Picking one lights its room through the graph's own focus path (`focusRefs` + `select`,
 * the path a search and Show already take). Pure.
 */

import { fileRefOf, type NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import { fileNameOf, pathOf } from '../graphModel';
import type { KnowledgeSearchHit } from '../types';

export const MAX_FILE_HITS = 7;

export interface SearchFileRow {
    /** The hit's FILE ref (a symbol hit's file): what the pick focuses and selects. */
    ref: string;
    /** The file's name. */
    label: string;
    /** Its path. */
    hint: string;
}

export function searchFileRows(hits: readonly KnowledgeSearchHit[] | null | undefined, max = MAX_FILE_HITS): SearchFileRow[] {
    const rows: SearchFileRow[] = [];
    const seen = new Set<string>();
    for (const hit of hits ?? []) {
        const path = pathOf(hit.ref);
        if (!path || seen.has(path)) continue;
        seen.add(path);
        // A symbol hit (`<file>#name`) stands for its file: the row focuses and selects the FILE, whose room it lights.
        rows.push({ ref: fileRefOf(hit.ref as NodeRef), label: fileNameOf(hit.ref), hint: path });
        if (rows.length >= max) break;
    }
    return rows;
}

/** Lights a file the search found: focuses it and selects it, as the search's own first hit is. */
export function pickSearchFile(graph: { focusRefs(refs: string[]): void; select(ref: string | null): void }, ref: string): void {
    graph.focusRefs([ref]);
    graph.select(ref);
}
