import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatLocalModelRef, localCatalogModel } from '@seanhogg/builderforce-local-inference';
import { EMBEDDER_CHAIN, QWEN3_EMBEDDING, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import type { BfiTextEmbedder } from './bonsaiEmbedder.js';
import {
    HOST_EMBEDDER_NO_ENGINE, HOST_EMBEDDER_NO_MODEL, configureHostEmbedder, hostEmbedder, hostEmbedderConfigured,
} from './hostEmbedder.js';

const link = QWEN3_EMBEDDING;

/** A fake `bfi` embedder at `dimensions`, naming the declared recipe. */
function engine(dimensions = 4): BfiTextEmbedder {
    return {
        embed: vi.fn(async (texts: readonly string[]) => ({
            vectors: texts.map(() => new Float32Array(dimensions)),
            dimensions,
            pooling: link.pooling,
            normalised: link.normalised,
            revision: link.revision,
        })),
    };
}

afterEach(() => configureHostEmbedder(undefined));

describe('host embedder: the declared chain on every bfi host', () => {
    it('regression: missing Qwen support reports once, keeps text search and never probes the model', async () => {
        const e = engine(1024);
        const report = vi.fn();
        let task: (() => Promise<void>) | undefined;
        configureHostEmbedder({ engine: () => e, stamp: () => 'file@1', revision: async () => undefined, idle: t => { task = t; }, report });
        expect(await hostEmbedder()).toBeUndefined();
        await task?.();
        expect(await hostEmbedder()).toBeUndefined();
        expect(e.embed).not.toHaveBeenCalled();
        expect(report).toHaveBeenCalledTimes(1);
        expect(String(report.mock.calls[0]![0])).toContain('exact + lexical');
    });

    it('has no embedder before a host configures it', async () => {
        expect(hostEmbedderConfigured()).toBe(false);
        expect(await hostEmbedder()).toBeUndefined();
    });

    it('regression: no native engine is REPORTED once, not skipped silently', async () => {
        const report = vi.fn();
        configureHostEmbedder({ engine: () => null, stamp: () => '/m.gguf@1', report });
        expect(await hostEmbedder()).toBeUndefined();
        expect(await hostEmbedder()).toBeUndefined();
        expect(report).toHaveBeenCalledTimes(1);
        expect(String((report.mock.calls[0]![0] as Error).message)).toMatch(new RegExp(`^${HOST_EMBEDDER_NO_ENGINE}:`));
    });

    it('regression: a model file that is not cached is REPORTED once, and the index stays exact + lexical', async () => {
        const report = vi.fn();
        configureHostEmbedder({ engine: () => engine(), stamp: () => undefined, report });
        expect(await hostEmbedder()).toBeUndefined();
        expect(await hostEmbedder()).toBeUndefined();
        expect(report).toHaveBeenCalledTimes(1);
        expect(String((report.mock.calls[0]![0] as Error).message)).toMatch(new RegExp(`^${HOST_EMBEDDER_NO_MODEL}:`));
    });

    it('reads cold until the idle load lands, never loading on the request, then warm and fingerprinted by the recipe', async () => {
        const embedder = engine(1024);
        let task: (() => Promise<void>) | undefined;
        configureHostEmbedder({ engine: () => embedder, stamp: () => '/models/qwen.gguf@1', revision: async () => 'r3', idle: (t) => { task = t; } });
        expect(await hostEmbedder()).toBeUndefined();
        expect(embedder.embed).not.toHaveBeenCalled();
        await task?.();
        const port = await hostEmbedder();
        expect(port?.dims).toBe(1024);
        expect(parseEmbeddingFingerprint(port?.fingerprint)).toMatchObject({
            vendor: link.vendor, model: link.model, dimension: 1024, revision: 'r3', pooling: 'last-token', normalised: true,
        });
    });

    it('a failed model load is handed to the report sink', async () => {
        const report = vi.fn();
        const broken: BfiTextEmbedder = { embed: vi.fn(async () => { throw new Error('bfi_embed_unsupported'); }) };
        let task: (() => Promise<void>) | undefined;
        configureHostEmbedder({ engine: () => broken, stamp: () => '/m.gguf@1', revision: async () => 'r3', report, idle: (t) => { task = t; } });
        await hostEmbedder();
        await task?.();
        expect(await hostEmbedder()).toBeUndefined();
        expect(broken.embed).toHaveBeenCalled();
        expect(String((report.mock.calls.at(-1)![0] as Error).message)).toContain('bfi_embed_unsupported');
    });

    it('the declared model is a bfi GGUF row of the local-inference catalog: one id, two catalogs held together', () => {
        const row = localCatalogModel(formatLocalModelRef('bfi', link.model));
        expect(row).toMatchObject({ runtime: 'bfi', model: link.model, format: 'gguf' });
        expect(row?.source.kind).toBe('hf-file');
        expect(row?.bytes).toBe(639_150_592);
        expect(row?.source).toMatchObject({ pin: { sha256: '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439' } });
    });

    it('regression: the Evermind and Ollama sources are gone: the model id is the declared one only', () => {
        expect(EMBEDDER_CHAIN.map((l) => l.id)).toEqual(['bonsai', 'cloud-failover']);
        for (const surface of ['vscode', 'agent-runtime'] as const) {
            expect(EMBEDDER_CHAIN.filter((l) => l.surfaces.includes(surface)).map((l) => l.model)).toEqual(['bonsai-4b-q1_0']);
        }
    });
});
