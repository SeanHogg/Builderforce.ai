import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatLocalModelRef, localCatalogModel } from '@seanhogg/builderforce-local-inference';
import { EMBEDDER_CHAIN, parseEmbeddingFingerprint } from '@seanhogg/builderforce-memory/knowledge';
import type { BfiTextEmbedder } from './bonsaiEmbedder.js';
import {
    HOST_EMBEDDER_NO_ENGINE, HOST_EMBEDDER_NO_MODEL, configureHostEmbedder, hostEmbedder, hostEmbedderConfigured,
} from './hostEmbedder.js';

const link = EMBEDDER_CHAIN[0]!;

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
        const embedder = engine(6);
        let task: (() => Promise<void>) | undefined;
        configureHostEmbedder({ engine: () => embedder, stamp: () => '/models/bonsai.gguf@1', idle: (t) => { task = t; } });
        expect(await hostEmbedder()).toBeUndefined();
        expect(embedder.embed).not.toHaveBeenCalled();
        await task?.();
        const port = await hostEmbedder();
        expect(port?.dims).toBe(6);
        expect(parseEmbeddingFingerprint(port?.fingerprint)).toMatchObject({
            vendor: link.vendor, model: link.model, dimension: 6, pooling: 'last-token', normalised: true,
        });
    });

    it('a failed model load is handed to the report sink', async () => {
        const report = vi.fn();
        const broken: BfiTextEmbedder = { embed: async () => { throw new Error('bfi_embed_unsupported'); } };
        let task: (() => Promise<void>) | undefined;
        configureHostEmbedder({ engine: () => broken, stamp: () => '/m.gguf@1', report, idle: (t) => { task = t; } });
        await hostEmbedder();
        await task?.();
        expect(await hostEmbedder()).toBeUndefined();
        expect(String((report.mock.calls.at(-1)![0] as Error).message)).toContain('bfi_embed_unsupported');
    });

    it('the declared model is a bfi GGUF row of the local-inference catalog: one id, two catalogs held together', () => {
        const row = localCatalogModel(formatLocalModelRef('bfi', link.model));
        expect(row).toMatchObject({ runtime: 'bfi', model: link.model, format: 'gguf' });
        expect(row?.source.kind).toBe('hf-file');
        // The packed weights the engine loads: Bonsai 4B's GGUF is ~0.57 GB.
        expect(row?.bytes).toBeGreaterThan(500_000_000);
    });

    it('regression: the Evermind and Ollama sources are gone: the model id is the declared one only', () => {
        expect(EMBEDDER_CHAIN.map((l) => l.id)).toEqual(['bonsai', 'cloud-failover']);
        for (const surface of ['vscode', 'agent-runtime'] as const) {
            expect(EMBEDDER_CHAIN.filter((l) => l.surfaces.includes(surface)).map((l) => l.model)).toEqual([link.model]);
        }
    });
});
