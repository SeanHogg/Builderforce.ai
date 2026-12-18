/**
 * MEM-09 "Incremental knowledge extraction": a refresh whose delta spans several chunks fails part-way, and the index still
 * serves the last complete revision exactly (digest, size, every lookup, the persisted file, the caller's checkpoint); a retry
 * from that checkpoint then completes and equals a clean full build of the same tree.
 *
 * The fixture is three areas (directories) of {@link PER_ZONE} files: two areas exceed one seed chunk (`SEED_CHUNK_FILES`),
 * so each area is its own chunk, in path order — alpha, bravo, charlie. The delta edits, renames and deletes in every area.
 */

import { describe, expect, it } from 'vitest';
import { loadKnowledgeIndex, srcRef, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { HostKnowledgeIndexCore } from './contract.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { buildSeedGraph, chunkByArea, extractFromSymbols, SEED_CHUNK_FILES, seedCodeCards, type SeedGraphBuilder, type SymbolFile } from './seedCode.js';
import { bucketEmbedder, manualIdle, memoryFiles } from './testkit.test-util.js';

const ROOT = 'repo';
const PATH = knowledgeIndexPath('/ws', ROOT);
const ZONES = ['alpha', 'bravo', 'charlie'] as const;
type Zone = (typeof ZONES)[number];
/**
 * Files per area: the fewest for which two areas together exceed one chunk even after the delta deletes one file per area
 * (2 × (PER_ZONE − 1) > SEED_CHUNK_FILES), so every area is a chunk of its own.
 */
const PER_ZONE = Math.floor(SEED_CHUNK_FILES / 2) + 2;
/** Each test seeds the fixture four times (initial, failed refresh, retry, clean build). */
const SEEDS_TIMEOUT_MS = 60_000;

const num = (i: number): string => String(i).padStart(4, '0');
const pathOf = (zone: Zone, i: number, moved = false): string => `src/${zone}/${zone}_${moved ? 'moved_' : ''}${num(i)}.ts`;
const symbolOf = (zone: Zone, i: number): string => `${zone}Fn${num(i)}`;
const fileOf = (path: string, symbol: string): SymbolFile => ({ path, symbols: [{ name: symbol, kind: 'function', line: 1, exported: true }] });

const INITIAL: SymbolFile[] = ZONES.flatMap((zone) => Array.from({ length: PER_ZONE }, (_, i) => fileOf(pathOf(zone, i), symbolOf(zone, i))));

/** In every area: file 0's export is renamed (an edit), file 1 is moved (a rename), file 2 is deleted. */
const REVISED: SymbolFile[] = ZONES.flatMap((zone) => Array.from({ length: PER_ZONE }, (_, i): SymbolFile[] => {
    if (i === 0) return [fileOf(pathOf(zone, 0), `${symbolOf(zone, 0)}V2`)];
    if (i === 1) return [fileOf(pathOf(zone, 1, true), symbolOf(zone, 1))];
    if (i === 2) return [];
    return [fileOf(pathOf(zone, i), symbolOf(zone, i))];
}).flat());

/** Every touched lookup (old and new names, both paths of a move, the deleted file) and a spread of untouched ones, per area. */
const QUERIES: string[] = ZONES.flatMap((zone) => [
    symbolOf(zone, 0), `${symbolOf(zone, 0)}V2`,
    symbolOf(zone, 1), `${zone}_${num(1)}.ts`, `${zone}_moved_${num(1)}.ts`,
    symbolOf(zone, 2), `${zone}_${num(2)}.ts`,
    ...Array.from({ length: 8 }, (_, k) => symbolOf(zone, 3 + k * 97)),
]);

interface Revision { digest: string; size: number; recalls: unknown[] }

async function revisionOf(index: HostKnowledgeIndexCore): Promise<Revision> {
    const recalls: unknown[] = [];
    for (const q of QUERIES) recalls.push(await index.recall(q));
    return { digest: await index.digest(), size: await index.size(), recalls };
}

/** Nothing of the failed refresh is visible: not even the first chunk's (alpha's) rows, which were staged before the failure. */
async function expectNoRowOfTheRefresh(index: HostKnowledgeIndexCore): Promise<void> {
    for (const zone of ZONES) {
        // The renamed export is no exact key of any card (lexical hits on its tokens, `alpha` / `fn`, match every file of the area).
        expect((await index.search(`${symbolOf(zone, 0)}V2`)).filter((h) => h.tier === 'exact')).toEqual([]);
        expect((await index.search(`${zone}_moved_${num(1)}.ts`)).map((h) => h.id)).not.toContain(srcRef(ROOT, pathOf(zone, 1, true)));
        expect((await index.search(symbolOf(zone, 2)))[0]?.id).toBe(srcRef(ROOT, pathOf(zone, 2)));
        expect((await index.search(symbolOf(zone, 0)))[0]?.id).toBe(srcRef(ROOT, pathOf(zone, 0)));
    }
}

/** The retried refresh equals a clean full build of {@link REVISED}: the same checkpoint, digest and lookups. */
async function expectCleanBuild(index: HostKnowledgeIndexCore, checkpoint: Set<string>, embedder?: () => EmbedderPort): Promise<void> {
    const clean = createHostKnowledgeIndex({ rootId: ROOT, idle: manualIdle(), ...(embedder ? { embedder: async () => embedder() } : {}) });
    expect([...checkpoint].sort()).toEqual([...await seedCodeCards(clean, REVISED)].sort());
    expect(await index.digest()).toBe(await clean.digest());
    expect(await index.size()).toBe(await clean.size());
    for (const q of QUERIES) expect(await index.search(q)).toEqual(await clean.search(q));
    for (const zone of ZONES) {
        expect((await index.search(`${symbolOf(zone, 0)}V2`))[0]).toMatchObject({ id: srcRef(ROOT, pathOf(zone, 0)), tier: 'exact' });
        expect((await index.search(symbolOf(zone, 2))).map((h) => h.id)).not.toContain(srcRef(ROOT, pathOf(zone, 2)));
    }
}

describe('host knowledge index — a refresh that fails part-way (MEM-09)', () => {
    it('the delta spans at least three chunks', () => {
        const chunks = chunkByArea(extractFromSymbols(ROOT, REVISED));
        expect(chunks.length).toBeGreaterThanOrEqual(3);
        expect(chunks[0]!.map((e) => e.sourceRef)).toContain(srcRef(ROOT, pathOf('alpha', 0)));
        expect(chunks[1]!.map((e) => e.sourceRef)).toContain(srcRef(ROOT, pathOf('bravo', 0)));
    });

    it('regression: chunk 2 failing to build rejects the refresh and leaves the last complete revision — digest, lookups, the persisted file and the checkpoint — with no row of chunk 1; a retry equals a clean build', async () => {
        const files = memoryFiles();
        const idle = manualIdle();
        const index = createHostKnowledgeIndex({ rootId: ROOT, path: PATH, files, idle });
        const checkpoint = await seedCodeCards(index, INITIAL);
        await idle.run();
        const persisted = files.store.get(PATH)!;
        const writes = files.renames.length;
        const before = await revisionOf(index);
        expect(loadKnowledgeIndex(persisted).digest()).toBe(before.digest);

        const staged: string[][] = [];
        const failAtChunk2: SeedGraphBuilder = async (request) => {
            staged.push(request.extracted.map((e) => e.sourceRef));
            if (staged.length === 2) throw new Error('chunk 2 extraction failed');
            return buildSeedGraph(request);
        };
        await expect(seedCodeCards(index, REVISED, { previous: checkpoint, build: failAtChunk2 })).rejects.toThrow('chunk 2 extraction failed');
        // Chunk 1 (alpha, with its edit, move and delete) was built before chunk 2 failed.
        expect(staged).toHaveLength(2);
        expect(staged[0]).toContain(srcRef(ROOT, pathOf('alpha', 1, true)));
        // Nothing was written, so no idle pass was asked to persist anything.
        expect(idle.pending()).toBe(false);

        expect(await revisionOf(index)).toEqual(before);
        await expectNoRowOfTheRefresh(index);
        await index.flush();
        expect(files.renames).toHaveLength(writes);
        expect(files.store.get(PATH)).toEqual(persisted);

        // The checkpoint never advanced: the retry starts from the last complete one.
        const next = await seedCodeCards(index, REVISED, { previous: checkpoint });
        await expectCleanBuild(index, next);
    }, SEEDS_TIMEOUT_MS);

    it('regression: a failure inside the commit itself — the embedder, after chunk 1\'s cards were written to the engine — restores the last complete revision; a retry equals a clean build', async () => {
        const inner = bucketEmbedder();
        const port = {
            fingerprint: inner.fingerprint, dims: inner.dims, armed: false, wroteChunk1: false,
            async embed(texts: string[]) {
                if (port.armed && texts.some((t) => t.includes('alpha_'))) port.wroteChunk1 = true;
                if (port.armed && texts.some((t) => t.includes('bravo_'))) throw new Error('embedder failed on chunk 2');
                return inner.embed(texts);
            },
        };
        const index = createHostKnowledgeIndex({ rootId: ROOT, idle: manualIdle(), embedder: async () => port });
        const checkpoint = await seedCodeCards(index, INITIAL);
        const before = await revisionOf(index);
        expect((await index.recall(symbolOf('alpha', 3))).tiers).toContain('dense');

        port.armed = true;
        await expect(seedCodeCards(index, REVISED, { previous: checkpoint })).rejects.toThrow('embedder failed on chunk 2');
        port.armed = false;
        // The failure came after chunk 1 had been written to the engine: the commit, not the staging, failed.
        expect(port.wroteChunk1).toBe(true);

        expect(await revisionOf(index)).toEqual(before);
        await expectNoRowOfTheRefresh(index);

        const next = await seedCodeCards(index, REVISED, { previous: checkpoint });
        await expectCleanBuild(index, next, () => bucketEmbedder());
    }, SEEDS_TIMEOUT_MS);
});
