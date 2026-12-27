import './historicalChain.test-util.js';
import { describe, expect, it, vi } from 'vitest';
import { EMBEDDER_CHAIN, isFingerprintCurrent, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import { bonsaiEmbedderSource, bonsaiPort, defaultEmbedderLink, type BfiEmbedResult, type BfiTextEmbedder } from './bonsaiEmbedder.js';
import { resolveWarmEmbedder } from './embedderChain.js';
import { manualIdle } from './testkit.test-util.js';

const link = defaultEmbedderLink();

/** A fake `bfi` embedder: one unit vector per text at `dimensions`, naming the recipe it ran. */
function engine(overrides: Partial<BfiEmbedResult> = {}, dimensions = 4): BfiTextEmbedder & { embed: ReturnType<typeof vi.fn> } {
    return {
        embed: vi.fn(async (texts: readonly string[]) => ({
            vectors: texts.map(() => Float32Array.from({ length: dimensions }, (_, d) => (d === 0 ? 1 : 0))),
            dimensions,
            pooling: link.pooling,
            normalised: link.normalised,
            revision: link.revision,
            ...overrides,
        })),
    };
}

describe('the declared default link', () => {
    it('is Bonsai 4B on bfi', () => {
        expect(link).toBe(EMBEDDER_CHAIN[0]);
        expect(link).toMatchObject({ id: 'bonsai', engine: 'bfi', pooling: 'last-token' });
    });
});

describe('bonsaiPort', () => {
    it('regression: the probe and all later answers must match native r4, including supplied labels', async () => {
        const e = engine({ revision: 'r4' });
        const port = await bonsaiPort(e, link, async () => 'r4');
        expect(parseEmbeddingFingerprint(port.fingerprint)?.revision).toBe('r4');
        for (const revision of ['r2', 'r4-web']) {
            await expect(bonsaiPort(engine({ revision }), link, async () => 'r4')).rejects.toThrow(/changed its recipe/);
            e.embed.mockResolvedValueOnce({ pooling: link.pooling, normalised: link.normalised, revision, dimensions: 4, vectors: [new Float32Array(4)] });
            await expect(port.embed(['a'])).rejects.toThrow(/changed its recipe/);
        }
        await expect(bonsaiPort(engine({ revision: 'r4-web' }), link, async () => 'r4-web')).rejects.toThrow(/r4-web/);
        await expect(bonsaiPort(engine({ revision: 'r4', wasm: true }))).rejects.toThrow(/wasm engine/);
    });

    it('learns the width from the engine and fingerprints the declared model at that width', async () => {
        const port = await bonsaiPort(engine({}, 2560));
        expect(port.dims).toBe(2560);
        expect(parseEmbeddingFingerprint(port.fingerprint)).toEqual({
            vendor: link.vendor, model: link.model, revision: link.revision, dimension: 2560, pooling: 'last-token', normalised: true,
        });
    });

    it('another width is another fingerprint, so its vectors are never mixed', async () => {
        const a = await bonsaiPort(engine({}, 2560));
        const b = await bonsaiPort(engine({}, 1024));
        expect(isFingerprintCurrent(a.fingerprint, b.fingerprint)).toBe(false);
    });

    it('embeds through the engine and checks the answer', async () => {
        const e = engine({}, 4);
        const port = await bonsaiPort(e);
        const vectors = await port.embed(['a', 'b']);
        expect(vectors).toHaveLength(2);
        expect(vectors[0]).toBeInstanceOf(Float32Array);
        expect(e.embed).toHaveBeenLastCalledWith(['a', 'b']);
    });

    it('refuses an engine whose recipe is not the declared one', async () => {
        await expect(bonsaiPort(engine({ pooling: 'mean' }))).rejects.toThrow(/not the declared one/);
        await expect(bonsaiPort(engine({ revision: 'r99' }))).rejects.toThrow(/bump the declaration/);
        await expect(bonsaiPort(engine({ normalised: false }))).rejects.toThrow(/not the declared one/);
    });

    it('refuses a width that changes between calls, and a short answer', async () => {
        let width = 4;
        const moving: BfiTextEmbedder = {
            embed: async (texts) => ({
                vectors: texts.map(() => new Float32Array(width)), dimensions: width, pooling: link.pooling, normalised: link.normalised, revision: link.revision,
            }),
        };
        const port = await bonsaiPort(moving);
        width = 8;
        await expect(port.embed(['a'])).rejects.toThrow(/expected 4/);
    });

    it('refuses an answer with fewer vectors than texts', async () => {
        const recipe = { dimensions: 4, pooling: link.pooling, normalised: link.normalised, revision: link.revision };
        let answers = 1;
        const short: BfiTextEmbedder = { embed: async (texts) => ({ ...recipe, vectors: texts.slice(0, answers).map(() => new Float32Array(4)) }) };
        const port = await bonsaiPort(short);
        answers = 0;
        await expect(port.embed(['a'])).rejects.toThrow(/0 vectors for 1 texts/);
    });
});

describe('bonsaiEmbedderSource', () => {
    it('is the default link, cold until an idle pass has loaded the model file the stamp names', async () => {
        const sched = manualIdle();
        const source = bonsaiEmbedderSource({ engine: engine({}, 4), stamp: () => '/models/m.gguf@1', idle: sched });
        expect(source.id).toBe(link.id);
        expect(source.warm()).toBe(false);
        expect(sched.pending()).toBe(true);
        await sched.run();
        expect(source.warm()).toBe(true);
        const port = await resolveWarmEmbedder([source]);
        expect(port?.dims).toBe(4);
        expect(port?.fingerprint.startsWith('emb1|bfi|')).toBe(true);
    });

    it('reports why a load failed and stays cold', async () => {
        const sched = manualIdle();
        const report = vi.fn();
        const source = bonsaiEmbedderSource({ engine: engine({ revision: 'r99' }), stamp: () => '/m.gguf@1', idle: sched, report });
        source.warm();
        await sched.run();
        expect(report).toHaveBeenCalledTimes(1);
        expect(source.warm()).toBe(false);
    });

    it('no model file ⇒ never warm, nothing scheduled', () => {
        const sched = manualIdle();
        const source = bonsaiEmbedderSource({ engine: engine(), stamp: () => undefined, idle: sched });
        expect(source.warm()).toBe(false);
        expect(sched.pending()).toBe(false);
    });
});

it('regression: the host reports a cut query or card once and keeps the vectors usable', async () => {
    const sched = manualIdle();
    const onTruncated = vi.fn();
    const result = { cutTokens: [0] };
    const service = engine(result);
    const source = bonsaiEmbedderSource({ engine: service, stamp: () => 'model@1', idle: sched, onTruncated });
    source.warm();
    await sched.run();
    const port = await resolveWarmEmbedder([source]);
    await port!.embed(['short']);
    expect(onTruncated).not.toHaveBeenCalled();
    result.cutTokens[0] = 48;
    expect(await port!.embed(['long'])).toHaveLength(1);
    await port!.embed(['again']);
    expect(onTruncated).toHaveBeenCalledTimes(1);
});

it('regression: a failed truncation notice does not discard a valid vector', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
        const sched = manualIdle();
        const source = bonsaiEmbedderSource({
            engine: engine({ cutTokens: [2] }), stamp: () => 'model@1', idle: sched,
            onTruncated: () => { throw new Error('no window'); },
        });
        source.warm();
        await sched.run();
        const port = await resolveWarmEmbedder([source]);
        expect(await port!.embed(['long'])).toHaveLength(1);
        expect(warn).toHaveBeenCalledOnce();
    } finally {
        warn.mockRestore();
    }
});
