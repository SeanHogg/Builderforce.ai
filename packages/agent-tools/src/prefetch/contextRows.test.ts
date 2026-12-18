import { describe, expect, it } from 'vitest';
import type { CapabilityProvider, SymbolFindResult } from '../capabilities.js';
import {
    CONTEXT_PRE_SEARCH, CONTEXT_PREFETCH_ROWS, SYMBOLS_WHERE_DEFINED, contextExecutors, rowsForSurface,
} from './contextRows.js';
import type { PrefetchRow } from './contract.js';

const SURFACES: PrefetchRow['surfaces'] = ['vscode', 'onprem', 'cloud', 'web'];
const ALL_IDS = CONTEXT_PREFETCH_ROWS.map((r) => r.id);
const signal = new AbortController().signal;

const found: SymbolFindResult = { ok: true, matches: [{ path: 'src/widget.ts', line: 12, kind: 'class', name: 'Widget', exported: true }] };

function caps(over: Partial<CapabilityProvider>): CapabilityProvider {
    return { capabilities: new Set(), ...over } as CapabilityProvider;
}

describe('context rows', () => {
    it('declares each row once with its label key', () => {
        expect(new Set(ALL_IDS).size).toBe(ALL_IDS.length);
        for (const r of CONTEXT_PREFETCH_ROWS) expect(r.labelKey).toBe(`prefetch.action.${r.id}`);
    });

    it('regression: no row claims a surface that has no workspace or gate executor (web, cloud), and no memory row exists', () => {
        const by = (id: string) => CONTEXT_PREFETCH_ROWS.find((r) => r.id === id)!;
        expect(by(SYMBOLS_WHERE_DEFINED).surfaces).toEqual(['vscode', 'onprem']);
        expect(by(CONTEXT_PRE_SEARCH).surfaces).toEqual(['vscode', 'onprem']);
        expect(ALL_IDS).not.toContain('memory.answer');
    });
});

describe('rowsForSurface', () => {
    it('registers every row that declares the surface when its executor is supplied', () => {
        for (const surface of SURFACES) {
            const expected = CONTEXT_PREFETCH_ROWS.filter((r) => r.surfaces.includes(surface)).map((r) => r.id);
            expect(rowsForSurface(surface, ALL_IDS).map((r) => r.id)).toEqual(expected);
        }
    });

    it('omits a row whose executor the host does not supply', () => {
        expect(rowsForSurface('onprem', [CONTEXT_PRE_SEARCH]).map((r) => r.id)).toEqual([CONTEXT_PRE_SEARCH]);
        expect(rowsForSurface('onprem', [])).toEqual([]);
    });

    it('omits a row on a surface it does not declare, even when supplied', () => {
        expect(rowsForSurface('web', ALL_IDS)).toEqual([]);
        expect(rowsForSurface('cloud', ALL_IDS)).toEqual([]);
    });

    it('takes the rows to assemble', () => {
        const row = { ...CONTEXT_PREFETCH_ROWS[0]!, id: 'x.y', surfaces: ['web' as const] };
        expect(rowsForSurface('web', ['x.y'], [row])).toEqual([row]);
    });
});

describe('contextExecutors', () => {
    it('supplies nothing without a definition index or tree search', () => {
        expect(contextExecutors(caps({}))).toEqual({});
    });

    it('answers a where-question from the definition index', async () => {
        const ex = contextExecutors(caps({ symbols: { find: async () => found } }));
        const r = await ex[SYMBOLS_WHERE_DEFINED]!.run('where is Widget defined', signal);
        expect(r?.actionId).toBe(SYMBOLS_WHERE_DEFINED);
        expect(r?.text).toContain('src/widget.ts:12');
    });

    it('declines a question that is not a where-question', async () => {
        const ex = contextExecutors(caps({ symbols: { find: async () => found } }));
        expect(await ex[SYMBOLS_WHERE_DEFINED]!.run('refactor Widget please', signal)).toBeUndefined();
    });

    it('pre-search carries the definitions the index finds', async () => {
        const ex = contextExecutors(caps({ symbols: { find: async () => found } }));
        const r = await ex[CONTEXT_PRE_SEARCH]!.run('how does `Widget` work', signal);
        expect(r?.actionId).toBe(CONTEXT_PRE_SEARCH);
        expect(r?.text).toContain('src/widget.ts');
    });

    it('regression: pre-search does not treat a lone capitalised English word as an identifier', async () => {
        const ex = contextExecutors(caps({ symbols: { find: async () => found } }));
        expect(await ex[CONTEXT_PRE_SEARCH]!.run('how does Widget work', signal)).toBeUndefined();
    });

    it('supplies pre-search but not where-defined when only tree search exists', () => {
        const ex = contextExecutors(caps({ repoRead: { searchCode: async () => ({ ok: true, matches: [] }) } as never }));
        expect(Object.keys(ex)).toEqual([CONTEXT_PRE_SEARCH]);
    });
});
