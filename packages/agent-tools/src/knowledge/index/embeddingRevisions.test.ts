/**
 * OWN-G035: the revision an engine states, the ones a declaration accepts, and the label its vectors get. Every link here
 * spells its accepted list (or its absence), so these hold with a memory package from before `acceptedRevisions` and after it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, QWEN3_EMBEDDING, createKnowledgeIndex, loadKnowledgeIndex, parseEmbeddingFingerprint, type EmbedderDeclaration } from '@seanhogg/builderforce-memory/knowledge';
import { bonsaiPort, type BfiTextEmbedder } from './bonsaiEmbedder.js';
import { acceptedRevisions, acceptsPort, embeddingGenerations, engineEmbeddingRevision, engineVectorFingerprint, holdsNewerVectors, indexChain, newerFingerprints } from './embeddingRevisions.js';
import { fingerprintOf } from './qwenLink.test-util.js';
import { configureHostEmbedder, hostEmbedder, hostEmbeddingRevision } from './hostEmbedder.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { indexFileName, olderIndexPaths } from './persistence.js';
import { fileGraph, manualIdle, memoryFiles, scriptedEmbedder } from './testkit.test-util.js';

const { acceptedRevisions: _declared, ...before } = EMBEDDER_CHAIN[0] as EmbedderDeclaration & { acceptedRevisions?: readonly string[] };
/** The link as a memory package from before the list declares it, and as a later one does. */
const old: EmbedderDeclaration = before;
const both = { ...before, acceptedRevisions: ['r1', 'r2'] } as EmbedderDeclaration;
const recipe = (revision: string) => ({ revision, pooling: 'last-token', normalised: true });

/** An engine whose answers name `revision`, which the test may change. */
function engine(revision: string) {
    const e = {
        revision,
        embed: vi.fn(async (texts: readonly string[]) => ({ vectors: texts.map(() => new Float32Array(4)), dimensions: 4, ...recipe(e.revision) })),
    };
    return e satisfies BfiTextEmbedder;
}

afterEach(() => configureHostEmbedder(undefined));

describe('the revision an engine states in support()', () => {
    it('regression: a supplied Qwen port must be native r3 and 1024 wide', () => {
        const port = (revision: string, dims = 1024, label = dims, link = QWEN3_EMBEDDING) => ({
            fingerprint: fingerprintOf(link, revision, label), dims, embed: async (texts: string[]) => texts.map(() => new Float32Array(dims)),
        });
        expect(acceptsPort(port('r3'), 'native')).toBe(true);
        expect(acceptsPort(port('r3-web'), 'native')).toBe(false);
        expect(acceptsPort(port('r3', 2), 'native')).toBe(false);
        expect(acceptsPort(port('r3', 2, 1024), 'native')).toBe(false);
        expect(acceptsPort(port('r3', 1024, 2), 'native')).toBe(false);
        for (const revision of ['r3', 'r3-web']) expect(acceptsPort(port(revision), 'web')).toBe(false);
        const other = port('custom', 2, 2, { ...QWEN3_EMBEDDING, vendor: 'another-provider' });
        expect(acceptsPort(other, 'web')).toBe(true);
    });

    it('regression: sibling generations never supersede each other on disk or in the accepted history', () => {
        for (const [host, own, other] of [['native', 'r4', 'r4-web'], ['web', 'r4-web', 'r4']] as const) {
            const chain = indexChain(host);
            const link = chain.find(l => l.id === 'bonsai')!;
            expect(embeddingGenerations(chain)).toEqual(['r1', 'r2', own, ...(host === 'native' ? ['qwen3-embedding-0.6b-q8_0.r3'] : [])]);
            expect(newerFingerprints(engineVectorFingerprint(link, 4, 'r2'), chain)).toEqual([engineVectorFingerprint(link, 4, own)]);
            expect(() => engineVectorFingerprint(link, 4, other)).toThrow(/not accepted/);
            expect(() => engineEmbeddingRevision({ embedding: recipe(other) }, link)).toThrow(/not the declared one/);
        }
    });

    it('regression: no record at all is unknown, never r1', () => {
        expect(engineEmbeddingRevision(undefined, both)).toBeUndefined();
        expect(engineEmbeddingRevision(null, both)).toBeUndefined();
    });

    it('a record without the field is an engine from before it: r1', () => {
        expect(engineEmbeddingRevision({ supported: true }, both)).toBe('r1');
        expect(engineEmbeddingRevision({ supported: true }, old)).toBe('r1');
    });

    it('reads a stated revision, whether or not the engine can run here', () => {
        expect(engineEmbeddingRevision({ embedding: recipe('r1') }, old)).toBe('r1');
        expect(engineEmbeddingRevision({ supported: false, reason: 'no_adapter', embedding: recipe('r2') }, both)).toBe('r2');
    });

    it('refuses an unlisted revision, another recipe and a malformed field', () => {
        expect(() => engineEmbeddingRevision({ embedding: recipe('r3') }, both)).toThrow(/r3.*not the declared one/);
        expect(() => engineEmbeddingRevision({ embedding: recipe('r2') }, old)).toThrow(/bump the declaration/);
        expect(() => engineEmbeddingRevision({ embedding: { ...recipe('r1'), pooling: 'mean' } }, both)).toThrow(/not the declared one/);
        for (const embedding of [null, 'r1', {}, { revision: 1 }]) expect(() => engineEmbeddingRevision({ embedding }, both)).toThrow(/no readable embedding recipe/);
    });
});

describe('the label of an engine\'s vectors', () => {
    const revisionOf = async (e: BfiTextEmbedder, link: EmbedderDeclaration, stated?: string) =>
        parseEmbeddingFingerprint((await bonsaiPort(e, link, async () => stated)).fingerprint)?.revision;

    it('regression: is the revision the engine reported', async () => {
        expect(await revisionOf(engine('r1'), old)).toBe('r1');
        expect(await revisionOf(engine('r1'), both, 'r1')).toBe('r1');
        expect(await revisionOf(engine('r2'), both, 'r2')).toBe('r2');
    });

    it('regression: a label needs a revision the declaration accepts', () => {
        expect(parseEmbeddingFingerprint(engineVectorFingerprint(both, 4, 'r2'))?.revision).toBe('r2');
        expect(() => engineVectorFingerprint(both, 4, 'r3')).toThrow(/r3 is not accepted \(r1, r2\)/);
        expect(() => engineVectorFingerprint(old, 4, 'r2')).toThrow(/r2 is not accepted \(r1\)/);
    });

    it('regression: r3 is refused, and so is r2 where only r1 is declared', async () => {
        await expect(bonsaiPort(engine('r3'), both)).rejects.toThrow(/r1 or r2/);
        await expect(bonsaiPort(engine('r2'), old)).rejects.toThrow(/not the declared one/);
    });

    it('regression: an engine that changes its revision mid-session is refused from then on', async () => {
        const e = engine('r1');
        const port = await bonsaiPort(e, both);
        await port.embed(['a']);
        e.revision = 'r2';
        await expect(port.embed(['a'])).rejects.toThrow(/changed its recipe/);
    });

    it('regression: an answer that disagrees with support() is refused', async () => {
        await expect(bonsaiPort(engine('r2'), both, async () => 'r1')).rejects.toThrow(/changed its recipe/);
        await expect(bonsaiPort(engine('r1'), both, async () => 'r2')).rejects.toThrow(/changed its recipe/);
    });
});

describe('a host whose engine states a recipe', () => {
    const PATH = '/ws/x.idx';
    async function stored() {
        const files = memoryFiles();
        const index = createHostKnowledgeIndex({ rootId: 'repo', path: PATH, files, idle: manualIdle(), embedder: async () => scriptedEmbedder('stored') });
        await index.upsertGraph(fileGraph('repo', 10));
        await index.flush();
        return { files, bytes: Buffer.from(files.store.get(PATH)!).toString('base64') };
    }
    async function flushUnder(config: Parameters<typeof configureHostEmbedder>[0]) {
        const { files, bytes } = await stored();
        configureHostEmbedder(config);
        const index = createHostKnowledgeIndex({ rootId: 'repo', path: PATH, files, idle: manualIdle(), embedder: hostEmbedder });
        await index.flush();
        await hostLoad?.();
        await index.flush();
        expect((await index.recall('file7.ts')).tiers).toEqual(['exact', 'lexical']);
        expect(Buffer.from(files.store.get(PATH)!).toString('base64')).toBe(bytes);
        expect([...files.store.keys()]).toEqual([PATH]);
    }
    let hostLoad: (() => Promise<void>) | undefined;
    const idle = (task: () => Promise<void>): void => { hostLoad = task; };

    it('regression: where the addon cannot load the revision is unknown, and the stored vectors stay as they are', async () => {
        hostLoad = undefined;
        await flushUnder({ engine: () => null, stamp: () => '/m.gguf@1', revision: async () => undefined, idle });
        expect(await hostEmbeddingRevision()).toBeUndefined();
    });

    it('regression: a stated recipe is no promise: an engine whose embed rejects is no embedder, and starts no rebuild', async () => {
        const report = vi.fn();
        await flushUnder({
            engine: () => ({ embed: async () => { throw new Error('webgpu_cannot_embed'); } }),
            stamp: () => '/m.gguf@1', revision: async () => 'r1', idle, report,
        });
        expect(await hostEmbeddingRevision()).toBe('r1');
        expect(await hostEmbedder()).toBeUndefined();
        expect(report.mock.calls.map(([e]) => String(e))).toEqual(['Error: webgpu_cannot_embed']);
    });
});

describe('a declaration without the accepted list', () => {
    it('accepts its one revision, keeps today\'s file name and knows no newer vectors', async () => {
        expect(acceptedRevisions(old)).toEqual(['r1']);
        expect(acceptedRevisions(both)).toEqual(['r1', 'r2']);
        expect(indexFileName('repo', acceptedRevisions(old))).toMatch(/^repo-[0-9a-f]{10}\.idx$/);
        expect(olderIndexPaths('/ws', 'repo', acceptedRevisions(old))).toEqual([]);
        const { fingerprint } = await bonsaiPort(engine('r1'), old);
        expect(newerFingerprints(fingerprint, [old])).toEqual([]);
        expect(newerFingerprints(fingerprint, [both])).toEqual([fingerprint.replace('|r1|', '|r2|')]);
        expect(newerFingerprints('some-other-model', [both])).toEqual([]);
        expect(holdsNewerVectors(new Uint8Array(), scriptedEmbedder(fingerprint), [old])).toBe(false);
    });

    it('regression: a stored index says so from its head, in the revision and the width the engine would accept', async () => {
        const at = (revision: string) => scriptedEmbedder(engineVectorFingerprint(both, 2560, revision));
        const stored = async (embedder: ReturnType<typeof scriptedEmbedder>) => {
            const index = createKnowledgeIndex({ embedder });
            await index.upsert([{ id: 'src:a', text: 'a card' }]);
            await index.compact();
            return index.serialize();
        };
        const [first, second] = [await stored(at('r1')), await stored(at('r2'))];
        for (const [bytes, embedder] of [[second, at('r1')], [first, at('r1')], [second, at('r2')], [second, { ...at('r1'), dims: 7 }]] as const) {
            const asked = newerFingerprints(embedder.fingerprint, [both]).some((fingerprint) => loadKnowledgeIndex(bytes, { ...embedder, fingerprint }).tiers().includes('dense'));
            expect(holdsNewerVectors(bytes, embedder, [both])).toBe(asked);
        }
        // Nothing after the head is read.
        expect(holdsNewerVectors(second.subarray(0, 200), at('r1'), [both])).toBe(true);
    });
});
