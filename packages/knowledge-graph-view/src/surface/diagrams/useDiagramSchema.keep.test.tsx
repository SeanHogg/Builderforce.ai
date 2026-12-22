// @vitest-environment jsdom
/** The ONE schema read: memoised per graph, and a patched graph of the same root keeps the last schema until the re-read lands. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { surfaceFixture } from '../../testing';
import type { SourceReader, SourceText } from '../../sourceTypes';
import type { DiagramId } from './catalog';
import { hasSchemaFiles, schemaFilesOf, useDiagramSchema } from './useDiagramSchema';

const base = surfaceFixture();
const withSchema = (graph: KnowledgeGraph): KnowledgeGraph => ({ ...graph, nodes: [...graph.nodes, { ...graph.nodes.find((n) => n.kind === 'file')!, ref: 'src:sys::db/schema.sql' as const, label: 'db/schema.sql' }] });
const graph = withSchema(base);
const SQL = ['CREATE TABLE orders (', '  id int primary key,', '  total int', ');'];
const text = (lines: string[]): SourceText => ({ startLine: 1, lines, truncated: false });

describe('schemaFilesOf / hasSchemaFiles', () => {
    it('regression: is memoised per graph, so the cameras asking every render never re-walk the files', () => {
        expect(schemaFilesOf(graph)).toBe(schemaFilesOf(graph));
        expect(schemaFilesOf({ ...graph })).not.toBe(schemaFilesOf(graph));
        expect(hasSchemaFiles(graph)).toBe(true);
    });
});

describe('useDiagramSchema', () => {
    it('regression: a patched graph of the same root keeps the last schema until the new read lands (no vanish-and-refill)', async () => {
        let release: (value: SourceText) => void = () => undefined;
        let calls = 0;
        const reader: SourceReader = () => {
            calls++;
            return calls === 1 ? Promise.resolve(text(SQL)) : new Promise<SourceText>((resolve) => { release = resolve; });
        };
        const { result, rerender } = renderHook(({ g }) => useDiagramSchema('erd', g, null, reader), { initialProps: { g: graph } });
        await waitFor(() => expect(result.current?.nodes.length).toBeGreaterThan(0));
        const first = result.current;
        // A patch: a new graph object of the same root, re-read through the reader.
        const patched: KnowledgeGraph = { ...graph, nodes: [...graph.nodes] };
        rerender({ g: patched });
        expect(result.current).toBe(first);
        await act(async () => { release(text([...SQL.slice(0, 3), '  , note text', ');'])); });
        await waitFor(() => expect(result.current).not.toBe(first));
        expect(result.current?.nodes.length).toBeGreaterThan(0);
    });

    it('drops the schema on another root, and is null while disabled', async () => {
        const reader: SourceReader = async () => text(SQL);
        const { result, rerender } = renderHook(({ g, id }) => useDiagramSchema(id, g, null, reader), { initialProps: { g: graph, id: 'erd' as DiagramId | null } });
        await waitFor(() => expect(result.current).not.toBeNull());
        rerender({ g: { ...graph, scope: { ...graph.scope, rootId: `${graph.scope.rootId}-other` } }, id: 'erd' });
        expect(result.current).toBeNull();
        rerender({ g: graph, id: null });
        expect(result.current).toBeNull();
    });
});
