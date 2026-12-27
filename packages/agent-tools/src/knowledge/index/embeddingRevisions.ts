/**
 * The embed recipe's revisions a declared model may report, oldest first (`acceptedRevisions` in memory's `EMBEDDER_CHAIN`),
 * and what their order decides. Two apps with different engines may open the same index file. If each rebuilt it for its own
 * revision, every start could embed every card again, so only a NEWER revision replaces stored vectors: an app with an older
 * engine keeps them and serves exact + lexical.
 */

import {
    QWEN3_EMBEDDING, acceptedRevisions, declaredEmbedderFingerprint, embedderChainFor, formatEmbeddingFingerprint, knowledgeIndexHeader, parseEmbeddingFingerprint,
    type EmbedderDeclaration, type EmbedderPort,
} from '@seanhogg/builderforce-memory/knowledge';
import type { DenseRanking } from './contract.js';
import { nativeEmbedderChain } from './nativeEmbedders.js';

export { acceptedRevisions, engineEmbeddingRevision, checkRecipe, type EmbedRecipe } from '@seanhogg/builderforce-memory/knowledge';

/** The host selects its history before loading an engine. Sibling revisions never supersede one another. */
export function indexChain(host: 'native' | 'web' = 'native'): readonly EmbedderDeclaration[] {
    return host === 'web' ? embedderChainFor('browser') : nativeEmbedderChain();
}

/** A supplied port must also belong to this host. Other providers use their own fingerprints. */
export function acceptsPort(port: EmbedderPort, host: 'native' | 'web' = 'native'): boolean {
    const key = parseEmbeddingFingerprint(port.fingerprint);
    if (!key) return true;
    // Qwen's absence from the browser chain does not make it a custom provider.
    const chain = host === 'web' ? [...indexChain(host), QWEN3_EMBEDDING] : indexChain(host);
    const link = chain.find(l => l.engine === 'bfi' && l.vendor === key.vendor && l.model === key.model);
    if (!link) return true;
    return (host !== 'web' || link.surfaces.includes('browser')) && acceptedRevisions(link).includes(key.revision)
        && key.pooling === link.pooling && key.normalised === link.normalised
        && key.dimension === port.dims && (link.dimension === undefined || link.dimension === port.dims);
}

/** The fusion values the declared model uses for its vectors. */
export function declaredRanking(link: EmbedderDeclaration): DenseRanking | undefined {
    return link.ranking;
}

/** The chain's `bfi` links, oldest first: the defaults before this one, then the default. */
const defaultsOldestFirst = (chain: readonly EmbedderDeclaration[]): EmbedderDeclaration[] => chain.filter((link) => link.engine === 'bfi').reverse();

/**
 * What each default model adds to the name of a file its vectors are kept in, oldest first: nothing for the oldest one, whose
 * files were named before there was another; `.<model>` for a later one.
 */
export function defaultModelInfixes(chain: readonly EmbedderDeclaration[] = nativeEmbedderChain()): readonly string[] {
    return defaultsOldestFirst(chain).map((link, i) => (i === 0 ? '' : `.${link.model}`));
}

/**
 * This build's embedding generations, oldest first: what its index files are named by (`persistence.ts`). The oldest
 * default's revisions stand for themselves, as they did when it was
 * the only one; a later link's carry its model, so no two models ever share a file.
 */
export function embeddingGenerations(chain: readonly EmbedderDeclaration[] = nativeEmbedderChain()): readonly string[] {
    const infixes = defaultModelInfixes(chain);
    return defaultsOldestFirst(chain).flatMap((link, i) => acceptedRevisions(link).map((revision) => `${infixes[i]}.${revision}`.slice(1)));
}

/** The reported revision is mandatory for engine vectors, even where the declaration has a legacy fallback. */
export function engineVectorFingerprint(link: EmbedderDeclaration, dimension: number, revision: string): string {
    return declaredEmbedderFingerprint(link, dimension, revision);
}

/** The revisions `link` accepts that are newer than `revision`: an engine at `revision` keeps their vectors. None for one it does not accept. */
export function newerRevisions(link: EmbedderDeclaration, revision: string): readonly string[] {
    const accepted = acceptedRevisions(link);
    const at = accepted.indexOf(revision);
    return at < 0 ? [] : accepted.slice(at + 1);
}

/** The fingerprints that differ from `fingerprint` only by a newer accepted revision; none for a model the chain does not declare. */
export function newerFingerprints(fingerprint: string, chain: readonly EmbedderDeclaration[] = nativeEmbedderChain()): string[] {
    const own = parseEmbeddingFingerprint(fingerprint);
    const link = own && chain.find((l) => l.vendor === own.vendor && l.model === own.model);
    if (!link) return [];
    return newerRevisions(link, own.revision).map((revision) => formatEmbeddingFingerprint({ ...own, revision }));
}

/** Whether the serialized index `bytes` holds vectors of a newer revision than `embedder`'s. */
export function holdsNewerVectors(bytes: Uint8Array, embedder: EmbedderPort, chain?: readonly EmbedderDeclaration[]): boolean {
    const newer = newerFingerprints(embedder.fingerprint, chain);
    if (newer.length === 0) return false;
    const stored = knowledgeIndexHeader(bytes);
    return stored.dims === embedder.dims && newer.includes(stored.fingerprint);
}
