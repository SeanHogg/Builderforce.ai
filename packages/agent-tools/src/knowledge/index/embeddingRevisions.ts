/**
 * The embed recipe's revisions a declared model may report, oldest first (`acceptedRevisions` in memory's `EMBEDDER_CHAIN`),
 * and what their order decides. Two apps with different engines may open the same index file. If each rebuilt it for its own
 * revision, every start could embed every card again, so only a NEWER revision replaces stored vectors: an app with an older
 * engine keeps them and serves exact + lexical.
 */

import {
    EMBEDDER_CHAIN, declaredEmbedderFingerprint, formatEmbeddingFingerprint, loadKnowledgeIndex, parseEmbeddingFingerprint,
    type EmbedderDeclaration, type EmbedderPort,
} from '@seanhogg/builderforce-memory/knowledge';

/** The revisions `link`'s engine may report, oldest first. A memory package from before the list declares only `revision`. */
export function acceptedRevisions(link: EmbedderDeclaration): readonly string[] {
    return (link as EmbedderDeclaration & { acceptedRevisions?: readonly string[] }).acceptedRevisions ?? [link.revision];
}

/**
 * The recipe revision a `bfi` engine states in its support record (`support().embedding`): the ONE place it is read, for the
 * vector labels and for a host's cache keys alike.
 *
 *   - no record (the addon could not load) ⇒ undefined: the revision is UNKNOWN, and nothing may be labelled by a guess;
 *   - a record without the field ⇒ an engine from before it, which runs the first revision;
 *   - a field that is malformed, or names a recipe `link` does not accept ⇒ throws: that engine is refused.
 *
 * The field names the recipe only. It is there even where the engine cannot embed, so it never says an embedder is available.
 */
export function engineEmbeddingRevision(support: object | null | undefined, link: EmbedderDeclaration): string | undefined {
    if (!support) return undefined;
    const accepted = acceptedRevisions(link);
    const stated = (support as { embedding?: unknown }).embedding;
    if (stated === undefined) return accepted[0];
    const recipe = (typeof stated === 'object' && stated !== null ? stated : {}) as Partial<EmbedRecipe>;
    if (typeof recipe.revision !== 'string') throw new Error(`embedder ${link.id}: the engine's support record states no readable embedding recipe (${JSON.stringify(stated)})`);
    checkRecipe(link, recipe as EmbedRecipe);
    return recipe.revision;
}

/**
 * The label of vectors `link`'s engine made: the ONE way to label them, always with the `revision` that engine reported and
 * never the declared one. Throws for a revision the link does not accept. (`declaredEmbedderFingerprint` alone is for links
 * whose vendor reports no revision. Its own `revision` argument is not used here: a memory package from before it ignores it.)
 */
export function engineVectorFingerprint(link: EmbedderDeclaration, dimension: number, revision: string): string {
    const accepted = acceptedRevisions(link);
    if (!accepted.includes(revision)) throw new Error(`embedder ${link.id}: revision ${revision} is not accepted (${accepted.join(', ')})`);
    return declaredEmbedderFingerprint({ ...link, revision }, dimension);
}

/** The recipe an engine says it runs: in its support record, and with every answer. */
export interface EmbedRecipe {
    pooling: string;
    normalised: boolean;
    revision: string;
}

/** Throws unless `got` is `link`'s recipe at a revision it accepts, or at exactly `revision` once that is known. */
export function checkRecipe(link: EmbedderDeclaration, got: EmbedRecipe, revision?: string): void {
    const accepted = revision === undefined ? acceptedRevisions(link) : [revision];
    if (got.pooling === link.pooling && got.normalised === link.normalised && accepted.includes(got.revision)) return;
    const why = revision === undefined
        ? "bump the declaration's revision with the engine's"
        : 'the engine changed its recipe, so these vectors cannot be compared with the ones before';
    throw new Error(
        `embedder ${link.id}: the engine's recipe (${got.pooling}, ${got.normalised ? 'l2' : 'raw'}, ${got.revision}) is not the declared one ` +
        `(${link.pooling}, ${link.normalised ? 'l2' : 'raw'}, ${accepted.join(' or ')}); ${why}`,
    );
}

/** The revisions `link` accepts that are newer than `revision`: an engine at `revision` keeps their vectors. None for one it does not accept. */
export function newerRevisions(link: EmbedderDeclaration, revision: string): readonly string[] {
    const accepted = acceptedRevisions(link);
    const at = accepted.indexOf(revision);
    return at < 0 ? [] : accepted.slice(at + 1);
}

/** The fingerprints that differ from `fingerprint` only by a newer accepted revision; none for a model the chain does not declare. */
export function newerFingerprints(fingerprint: string, chain: readonly EmbedderDeclaration[] = EMBEDDER_CHAIN): string[] {
    const own = parseEmbeddingFingerprint(fingerprint);
    const link = own && chain.find((l) => l.vendor === own.vendor && l.model === own.model);
    if (!link) return [];
    return newerRevisions(link, own.revision).map((revision) => formatEmbeddingFingerprint({ ...own, revision }));
}

/**
 * Whether the serialized index `bytes` holds vectors of a newer revision than `embedder`'s. Asked of the engine itself (its
 * dense tier is there only for an embedder of the stored fingerprint), one load per newer revision: none for the newest engine.
 */
export function holdsNewerVectors(bytes: Uint8Array, embedder: EmbedderPort, chain?: readonly EmbedderDeclaration[]): boolean {
    return newerFingerprints(embedder.fingerprint, chain).some((fingerprint) =>
        loadKnowledgeIndex(bytes, { ...embedder, fingerprint }).tiers().includes('dense'));
}
