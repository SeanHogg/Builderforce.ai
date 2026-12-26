/**
 * The embed recipe's revisions a declared model may report, oldest first (`acceptedRevisions` in memory's `EMBEDDER_CHAIN`),
 * and what their order decides. Two apps with different engines may open the same index file. If each rebuilt it for its own
 * revision, every start could embed every card again, so only a NEWER revision replaces stored vectors: an app with an older
 * engine keeps them and serves exact + lexical.
 */

import {
    EMBEDDER_CHAIN, declaredEmbedderFingerprint, formatEmbeddingFingerprint, knowledgeIndexHeader, parseEmbeddingFingerprint,
    type EmbedderDeclaration, type EmbedderPort,
} from '@seanhogg/builderforce-memory/knowledge';
import type { DenseRanking } from './contract.js';

/** What a declaration may say that the type of an earlier memory package does not have. */
type LaterDeclaration = EmbedderDeclaration & { acceptedRevisions?: readonly string[]; engineKey?: string; ranking?: DenseRanking };

/** The revisions `link`'s engine may report, oldest first. A memory package from before the list declares only `revision`. */
export function acceptedRevisions(link: EmbedderDeclaration): readonly string[] {
    return (link as LaterDeclaration).acceptedRevisions ?? [link.revision];
}

/** The fusion values `link` declares for its vectors; none ⇒ the index's own. */
export function declaredRanking(link: EmbedderDeclaration): DenseRanking | undefined {
    return (link as LaterDeclaration).ranking;
}

/** The chain's `bfi` links, oldest first: the defaults before this one, then the default. */
const defaultsOldestFirst = (chain: readonly EmbedderDeclaration[]): EmbedderDeclaration[] => chain.filter((link) => link.engine === 'bfi').reverse();

/**
 * What each default model adds to the name of a file its vectors are kept in, oldest first: nothing for the oldest one, whose
 * files were named before there was another; `.<model>` for a later one.
 */
export function defaultModelInfixes(chain: readonly EmbedderDeclaration[] = EMBEDDER_CHAIN): readonly string[] {
    return defaultsOldestFirst(chain).map((link, i) => (i === 0 ? '' : `.${link.model}`));
}

/**
 * This build's embedding generations, oldest first: what its index files are named by (`persistence.ts`). The oldest
 * default's revisions stand for themselves, as they did when it was
 * the only one; a later link's carry its model, so no two models ever share a file.
 */
export function embeddingGenerations(chain: readonly EmbedderDeclaration[] = EMBEDDER_CHAIN): readonly string[] {
    const infixes = defaultModelInfixes(chain);
    return defaultsOldestFirst(chain).flatMap((link, i) => acceptedRevisions(link).map((revision) => `${infixes[i]}.${revision}`.slice(1)));
}

/** The revision every engine ran before engines stated one. */
const UNSTATED_REVISION = 'r1';

/**
 * The recipe revision a `bfi` engine states for `link` in its support record: the ONE place it is read, for the vector labels
 * and for a host's cache keys alike. A link with an `engineKey` is stated in `embeddingModels` under that key and nowhere
 * else, any other in `embedding`. Both are looked for by presence: the record's `contractVersion` did not move with them.
 *
 *   - no record (the addon could not load) ⇒ undefined: the revision is UNKNOWN, and nothing may be labelled by a guess;
 *   - a record with neither field ⇒ an engine from before them, which runs `r1`: refused by a link that does not accept it;
 *   - a link's own entry missing ⇒ throws: that engine does not know the model;
 *   - a field that is malformed, or names a recipe `link` does not accept ⇒ throws: that engine is refused.
 *
 * The field names the recipe only, and the recipe in every answer has the last word (`bonsaiEmbedder.ts`). It is there even where the engine cannot embed, so it never says an embedder is available.
 */
export function engineEmbeddingRevision(support: object | null | undefined, link: EmbedderDeclaration): string | undefined {
    if (!support) return undefined;
    const { embedding, embeddingModels } = support as { embedding?: unknown; embeddingModels?: Record<string, unknown> | null };
    const { engineKey } = link as LaterDeclaration;
    if (engineKey === undefined && embedding === undefined && embeddingModels === undefined && acceptedRevisions(link).includes(UNSTATED_REVISION)) return UNSTATED_REVISION;
    if (engineKey !== undefined && !(embeddingModels && Object.hasOwn(embeddingModels, engineKey))) {
        throw new Error(`embedder ${link.id}: this engine does not state how it embeds ${engineKey}, so it is not used for it. Update the engine`);
    }
    const stated = engineKey === undefined ? embedding : embeddingModels![engineKey];
    const recipe = (typeof stated === 'object' && stated !== null ? stated : {}) as Partial<EmbedRecipe>;
    if (typeof recipe.revision !== 'string') throw new Error(`embedder ${link.id}: the engine's support record states no readable embedding recipe (${JSON.stringify(stated) ?? 'none'})`);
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

/** Whether the serialized index `bytes` holds vectors of a newer revision than `embedder`'s. */
export function holdsNewerVectors(bytes: Uint8Array, embedder: EmbedderPort, chain?: readonly EmbedderDeclaration[]): boolean {
    const newer = newerFingerprints(embedder.fingerprint, chain);
    if (newer.length === 0) return false;
    const stored = knowledgeIndexHeader(bytes);
    return stored.dims === embedder.dims && newer.includes(stored.fingerprint);
}
