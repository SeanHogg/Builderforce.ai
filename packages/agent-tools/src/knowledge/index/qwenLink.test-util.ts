/**
 * A second model as the default embedder, spelled here so the tests hold with a memory package from before it is declared.
 */
import { EMBEDDER_CHAIN, formatEmbeddingFingerprint, type EmbedderDeclaration } from '@seanhogg/builderforce-memory/knowledge';
import type { DenseRanking } from './contract.js';

type Declared = EmbedderDeclaration & { acceptedRevisions: readonly string[]; engineKey?: string; ranking?: DenseRanking };

/** Found by its id, so these hold whichever model is the default. */
const bonsai = EMBEDDER_CHAIN.find((link) => link.id === 'bonsai')!;

/** The default of today: `r1` and `r2` accepted, no key of its own. */
export const BONSAI_LINK: Declared = { ...bonsai, acceptedRevisions: ['r1', 'r2'] };

export const QWEN_LINK: Declared = {
    ...bonsai, id: 'qwen3-embedding', model: 'qwen3-embedding-0.6b-q8_0', revision: 'r3', acceptedRevisions: ['r3'],
    engineKey: 'qwen3-embedding-0.6b', ranking: { rrfK: 10, vectorWeight: 3 },
};

export const recipeOf = (revision: string) => ({ revision, pooling: 'last-token', normalised: true });

export const fingerprintOf = (link: EmbedderDeclaration, revision: string, dimension = 16): string =>
    formatEmbeddingFingerprint({ vendor: link.vendor, model: link.model, revision, dimension, pooling: 'last-token', normalised: true });
