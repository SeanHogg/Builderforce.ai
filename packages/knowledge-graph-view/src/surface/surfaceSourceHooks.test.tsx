// @vitest-environment jsdom
/** The hooks `KnowledgeGraphView` composes (moved out of it unchanged): the source readers, the code location, the acceptance trace. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { surfaceFixture } from '../testing';
import type { KnowledgeGraphSource, SyncStatus } from '../types';
import { fileNodesOf } from './outlineGraph';
import { useCodeLocation } from './useCodeLocation';
import { useReviewAcceptanceTrace } from './useReviewAcceptanceTrace';
import { useSourceReaders } from './useSourceReaders';

const range = { startLine: 1, endLine: 2 };

describe('useSourceReaders', () => {
    it('binds each reader to the root on show and traces the symbols call', async () => {
        const trace = vi.fn();
        const source = { symbolsOf: vi.fn(async () => []), readSource: vi.fn(async () => null), readSourceAt: vi.fn(async () => null) } as unknown as KnowledgeGraphSource;
        const { result } = renderHook(() => useSourceReaders(source, 'r1', trace));
        await result.current.symbols!(['a']);
        await result.current.readSource!('a.ts', range);
        await result.current.readSourceAt!('a.ts', 'abc', range);
        expect(source.symbolsOf).toHaveBeenCalledWith('r1', ['a']);
        expect(source.readSource).toHaveBeenCalledWith('r1', 'a.ts', range);
        expect(source.readSourceAt).toHaveBeenCalledWith('r1', 'a.ts', 'abc', range);
        expect(trace.mock.calls.map((c) => c[0])).toEqual(['symbols requested', 'symbols loaded']);
    });

    it('gives none without a root or without the call, and traces a failed symbols read', async () => {
        const trace = vi.fn();
        expect(renderHook(() => useSourceReaders({} as KnowledgeGraphSource, 'r1', trace)).result.current).toEqual({ symbols: undefined, readSource: undefined, readSourceAt: undefined });
        const failing = { symbolsOf: vi.fn(async () => { throw new Error('gone'); }) } as unknown as KnowledgeGraphSource;
        expect(renderHook(() => useSourceReaders(failing, null, trace)).result.current.symbols).toBeUndefined();
        const { result } = renderHook(() => useSourceReaders(failing, 'r1', trace));
        await expect(result.current.symbols!(['a'])).rejects.toThrow('gone');
        expect(trace.mock.calls.at(-1)![0]).toBe('symbols failed');
    });
});

describe('useCodeLocation', () => {
    it('builds the hierarchy, picks a file on this root only, and traces both', () => {
        const graph = surfaceFixture(), trace = vi.fn();
        const file = fileNodesOf(graph)[0]!.ref;
        const { result, rerender } = renderHook(({ g }) => useCodeLocation(g, g, 'Shop', L.surface.layers, 'architecture', trace), { initialProps: { g: graph } });
        expect(result.current.codeFiles.size).toBeGreaterThan(0);
        expect(trace.mock.calls.some((c) => c[0] === 'code hierarchy ready')).toBe(true);
        act(() => result.current.selectCode(file));
        expect(result.current.codeRef).toBe(file);
        rerender({ g: surfaceFixture('other') });
        expect(result.current.codeRef).toBeNull();
        act(() => result.current.selectCode(null));
        expect(result.current.codeRef).toBeNull();
    });
});

describe('useReviewAcceptanceTrace', () => {
    it('records once per settled graph and status, and nothing while unsettled', () => {
        const graph = surfaceFixture(), trace = vi.fn();
        const status = null as SyncStatus | null;
        const { rerender } = renderHook(({ settled }) => useReviewAcceptanceTrace(graph, settled, status, trace), { initialProps: { settled: false } });
        expect(trace).not.toHaveBeenCalled();
        rerender({ settled: true });
        rerender({ settled: true });
        expect(trace).toHaveBeenCalledTimes(1);
        expect(trace.mock.calls[0]![0]).toBe('review acceptance');
        expect(JSON.parse(trace.mock.calls[0]![1] as string).rootId).toBe(graph.scope.rootId);
    });
});
