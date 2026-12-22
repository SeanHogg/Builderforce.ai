/**
 * The source's per-root readers the surface hands its parts (`useSurface`, the stage's code pane and diagrams): the symbols
 * of some files (timed into the render trace), a line range of a file, and a line range at a revision. Each is bound to the
 * root on show; a source without the call (or no root yet) gives none.
 */
import { useMemo } from 'react';
import type { RenderTrace } from '../renderTrace';
import type { KnowledgeGraphSource, SourceRange, SourceReader, SourceReaderAt } from '../types';
import type { SymbolLoader } from './transit/useDrill';

export interface SourceReaders {
    symbols: SymbolLoader | undefined;
    readSource: SourceReader | undefined;
    readSourceAt: SourceReaderAt | undefined;
}

export function useSourceReaders(source: KnowledgeGraphSource, rootId: string | null, trace: RenderTrace): SourceReaders {
    const symbols = useMemo(() => (source.symbolsOf && rootId ? async (refs: string[]) => {
        const start = performance.now();
        const detail = `root=${rootId} files=${refs.length}`;
        trace('symbols requested', detail);
        try {
            const records = await source.symbolsOf!(rootId, refs);
            trace('symbols loaded', `${detail} records=${records.length} elapsed=${Math.round(performance.now() - start)}ms`);
            return records;
        } catch (error) {
            trace('symbols failed', detail, error instanceof Error ? error : new Error(String(error)));
            throw error;
        }
    } : undefined), [source, rootId, trace]);
    const readSource = useMemo(() => (source.readSource && rootId ? (path: string, range: SourceRange) => source.readSource!(rootId, path, range) : undefined), [source, rootId]);
    const readSourceAt = useMemo(() => (source.readSourceAt && rootId ? (path: string, rev: string, range: SourceRange) => source.readSourceAt!(rootId, path, rev, range) : undefined), [source, rootId]);
    return { symbols, readSource, readSourceAt };
}
