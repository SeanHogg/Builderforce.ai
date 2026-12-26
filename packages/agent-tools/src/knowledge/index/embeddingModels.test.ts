/** A second embedding model beside the first: where its recipe is read, what its index file is named, and how its vectors rank. */
import { describe, expect, it, vi } from 'vitest';
import * as memory from '@seanhogg/builderforce-memory/knowledge';
import { localCatalogModel } from '@seanhogg/builderforce-local-inference';
import { bonsaiPort } from './bonsaiEmbedder.js';
import { withEmbedDeadline } from './embedDeadline.js';
import { defaultModelInfixes, embeddingGenerations, engineEmbeddingRevision } from './embeddingRevisions.js';
import { PartialVectors } from './partialVectors.js';
import { BONSAI_LINK, QWEN_LINK, recipeOf } from './qwenLink.test-util.js';

const engine = (revision: string) => ({
    embed: vi.fn(async (texts: readonly string[]) => ({ vectors: texts.map(() => new Float32Array(4)), dimensions: 4, ...recipeOf(revision) })),
});

describe('the revision an engine states for one model', () => {
    it('regression: an engine from before both fields runs r1: Bonsai takes it, Qwen is refused', () => {
        expect(engineEmbeddingRevision({ contractVersion: 7 }, BONSAI_LINK)).toBe('r1');
        expect(() => engineEmbeddingRevision({ contractVersion: 7 }, QWEN_LINK)).toThrow(/does not state how it embeds qwen3-embedding-0\.6b/);
    });

    it('regression: a link with a key is read from its own entry only', () => {
        const embeddingModels = { 'qwen3-embedding-0.6b': recipeOf('r3') };
        expect(engineEmbeddingRevision({ embedding: recipeOf('r2'), embeddingModels }, QWEN_LINK)).toBe('r3');
        for (const support of [{ embedding: recipeOf('r3') }, { embedding: recipeOf('r3'), embeddingModels: {} }, { embeddingModels: null }, { embeddingModels: { other: recipeOf('r3') } }]) {
            expect(() => engineEmbeddingRevision(support, QWEN_LINK)).toThrow(/does not state how it embeds/);
        }
        expect(() => engineEmbeddingRevision({ embeddingModels: { 'qwen3-embedding-0.6b': recipeOf('r2') } }, QWEN_LINK)).toThrow(/r2.*not the declared one/);
        expect(() => engineEmbeddingRevision({ embeddingModels: { 'qwen3-embedding-0.6b': {} } }, QWEN_LINK)).toThrow(/no readable embedding recipe/);
    });

    it('regression: a link without a key is read from `embedding`, whatever models are listed; the list alone does not mean r1', () => {
        const embeddingModels = { 'qwen3-embedding-0.6b': recipeOf('r3') };
        expect(engineEmbeddingRevision({ embedding: recipeOf('r2'), embeddingModels }, BONSAI_LINK)).toBe('r2');
        expect(() => engineEmbeddingRevision({ embeddingModels }, BONSAI_LINK)).toThrow(/no readable embedding recipe/);
    });

    it('regression: the browser build\'s own revision is refused like any other the link does not accept, stated or answered', async () => {
        const stated = { embeddingModels: { 'qwen3-embedding-0.6b': recipeOf('r3-web') } };
        expect(() => engineEmbeddingRevision(stated, QWEN_LINK)).toThrow(/r3-web.*not the declared one/);
        await expect(bonsaiPort(engine('r3-web'), QWEN_LINK)).rejects.toThrow(/r3-web.*not the declared one/);
        const answers = engine('r3');
        const port = await bonsaiPort(answers, QWEN_LINK);
        answers.embed.mockResolvedValueOnce({ vectors: [new Float32Array(4)], dimensions: 4, ...recipeOf('r3-web') });
        await expect(port.embed(['a'])).rejects.toThrow(/r3-web/);
    });

    it('an r2 answer is refused though the support record lists the model', async () => {
        const stated = async () => engineEmbeddingRevision({ embeddingModels: { 'qwen3-embedding-0.6b': recipeOf('r3') } }, QWEN_LINK);
        await expect(bonsaiPort(engine('r2'), QWEN_LINK, stated)).rejects.toThrow(/r2/);
        const answers = engine('r3');
        const port = await bonsaiPort(answers, QWEN_LINK, stated);
        answers.embed.mockResolvedValueOnce({ vectors: [new Float32Array(4)], dimensions: 4, ...recipeOf('r2') });
        await expect(port.embed(['a'])).rejects.toThrow(/r2/);
    });
});

describe('the names of index files', () => {
    it('regression: a later default model never takes the plain name of the first one', () => {
        expect(embeddingGenerations([BONSAI_LINK])).toEqual(['r1', 'r2']);
        expect(embeddingGenerations([QWEN_LINK, BONSAI_LINK])).toEqual(['r1', 'r2', 'qwen3-embedding-0.6b-q8_0.r3']);
        expect(defaultModelInfixes([BONSAI_LINK])).toEqual(['']);
        expect(defaultModelInfixes([QWEN_LINK, BONSAI_LINK])).toEqual(['', '.qwen3-embedding-0.6b-q8_0']);
    });
});

describe('the ranking a link declares', () => {
    it('regression: reaches the index through every wrapper of the port; a link without one adds nothing', async () => {
        const port = withEmbedDeadline(await bonsaiPort(engine('r3'), QWEN_LINK));
        expect(port.ranking).toEqual({ rrfK: 10, vectorWeight: 3 });
        const partial = await PartialVectors.open(port, undefined, undefined, () => {});
        expect(partial.port(() => {}).ranking).toEqual({ rrfK: 10, vectorWeight: 3 });
        expect('ranking' in withEmbedDeadline(await bonsaiPort(engine('r1'), BONSAI_LINK))).toBe(false);
    });
});

const declared = memory.QWEN3_EMBEDDING;
describe('the declared Qwen link', () => {
    it('is the one these tests use, and names a pinned catalog row', () => {
        expect(declared).toMatchObject({ model: QWEN_LINK.model, engineKey: QWEN_LINK.engineKey, acceptedRevisions: ['r3'], ranking: QWEN_LINK.ranking });
        expect(localCatalogModel(`local/bfi/${declared.model}`)?.source).toMatchObject({ kind: 'hf-file', pin: {} });
    });
});
