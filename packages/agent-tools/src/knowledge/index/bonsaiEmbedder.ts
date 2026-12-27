/**
 * The shared source for native knowledge indexes. Upgraded hosts select Qwen3-Embedding
 * by default and use the general recipe for a supplied model.
 *
 * The engine is brain-embedded's `createBfiEmbedder` (the native addon in the editor and the
 * agent runtime, the wasm in a page); it is taken structurally so this package imports
 * neither. The port's fingerprint is built from the selected declaration and the
 * width and recipe REVISION the ENGINE returned — never from a constant here — so a store written
 * by another model, another recipe revision or another width is another fingerprint and is
 * re-embedded, not mixed. A recipe the declaration does not accept is refused
 * (`embeddingRevisions.ts`), and so is any answer whose revision is not the one the engine
 * stated in its support record and gave at first. Browser vectors are refused here,
 * including those from older builds that shared a revision with the native engine.
 */

import type { EmbedderDeclaration, EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { generalEmbedderLink, nativeEmbedderChain } from './nativeEmbedders.js';
import type { CountedVectors, HostEmbedderPort, IdleScheduler, WarmEmbedderSource } from './contract.js';
import { idleLoadedEmbedder } from './embedderChain.js';
import { isFileRefusal, toldRefusal } from './embeddingRefused.js';
import { checkRecipe, declaredRanking, engineVectorFingerprint, type EmbedRecipe } from './embeddingRevisions.js';

/** What `createBfiEmbedder(...).embed` returns, structurally. */
export interface BfiEmbedResult extends EmbedRecipe {
    vectors: Float32Array[];
    dimensions: number;
    /** {@link CountedVectors.cutTokens}. */
    cutTokens?: readonly number[];
    /** The wasm engine made them. */
    wasm?: boolean;
}

/** The revision the engine states (`engineEmbeddingRevision`); undefined where it cannot be asked. Rejects a refused recipe. */
export type StatedRevision = () => Promise<string | undefined>;

/** A host's embedding engine, structurally (`BfiEmbedder` of `@seanhogg/builderforce-brain-embedded/bfi`). */
export interface BfiTextEmbedder {
    embed(texts: readonly string[], signal?: AbortSignal): Promise<BfiEmbedResult>;
}

/** A fixed text whose embedding's length is the model's width. */
const DIMS_PROBE = 'dimensions';

/** The opted-in native default. Browser hosts use memory's surface-specific chain. */
export function defaultEmbedderLink(): EmbedderDeclaration {
    return nativeEmbedderChain()[0]!;
}

/**
 * The port over `engine`, its width and revision learned by one probe embed. Throws when the
 * engine's recipe is not one the declaration accepts, or not the one it `stated`. Once the engine
 * refuses its model file (`embeddingRefused.ts`) it is not asked again: every later call rejects
 * the same way, and `onRefused` hears it once.
 */
export async function bonsaiPort(
    engine: BfiTextEmbedder, link: EmbedderDeclaration = defaultEmbedderLink(), stated?: StatedRevision, onRefused?: (refusal: Error) => void,
    onTruncated?: () => void,
): Promise<HostEmbedderPort> {
    const expected = await stated?.();
    if (stated && link.engineKey && !expected) {
        throw new Error(`embedder ${link.id}: the engine did not state its recipe for ${link.engineKey}; knowledge search serves exact + lexical only`);
    }
    const ask = async (texts: readonly string[]): Promise<BfiEmbedResult> => {
        const out = await engine.embed(texts).catch((e: unknown) => { throw toldRefusal(e); });
        if (out.wasm) throw new Error(`embedder ${link.id}: the wasm engine's vectors are not the native engine's, so they are not used in an index`);
        return out;
    };
    const probe = await ask([DIMS_PROBE]);
    checkRecipe(link, probe, expected);
    const dims = probe.dimensions;
    const revision = probe.revision;
    const fingerprint = engineVectorFingerprint(link, dims, revision);
    const ranking = declaredRanking(link);
    let refused: Error | undefined;
    let told = false;
    const embedCounted = async (texts: string[]): Promise<CountedVectors> => {
        if (refused) throw refused;
        const out = await ask(texts).catch((e: unknown) => {
            if (isFileRefusal(e) && !refused) onRefused?.(refused = e);
            throw e;
        });
        checkRecipe(link, out, revision);
        if (out.dimensions !== dims) throw new Error(`embedder ${link.id}: ${out.dimensions} dims, expected ${dims}`);
        if (out.vectors.length !== texts.length) throw new Error(`embedder ${link.id}: ${out.vectors.length} vectors for ${texts.length} texts`);
        if (!told && out.cutTokens?.some((count) => count > 0)) {
            told = true;
            try { onTruncated?.(); } catch (error) { console.warn('[knowledge-index] truncation notice failed', error); }
        }
        return { vectors: out.vectors, ...(out.cutTokens ? { cutTokens: out.cutTokens } : {}) };
    };
    return {
        fingerprint,
        dims,
        ...(ranking ? { ranking } : {}),
        embedCounted,
        embed: async (texts) => (await embedCounted(texts)).vectors,
    };
}

export interface BonsaiEmbedderSourceOptions {
    engine: BfiTextEmbedder;
    /** The model file on disk now, as a stamp (its path and save time); undefined when not cached. */
    stamp(): string | undefined;
    /** Its OWN idle scheduler (see {@link idleLoadedEmbedder}). */
    idle: IdleScheduler;
    /** Told why the model could not load. */
    report?: (error: unknown) => void;
    /** A supplied model has its own identity even when it uses the catalog recipe. */
    localModelId?(stamp: string): string;
    onTruncated?: () => void;
    link?: EmbedderDeclaration;
    stated?: StatedRevision;
}

/**
 * The source: cold until an idle pass has loaded the model, then warm. A new stamp (the file
 * was replaced) reloads it. A file the engine refuses leaves it cold for that stamp.
 */
export function bonsaiEmbedderSource(options: BonsaiEmbedderSourceOptions): WarmEmbedderSource {
    const link = options.link ?? (options.localModelId ? generalEmbedderLink() : defaultEmbedderLink());
    let refusedStamp: string | undefined;
    let resident: string | undefined;
    const source = idleLoadedEmbedder({
        id: link.id,
        stamp: options.stamp,
        load: (stamp) => {
            const model = options.localModelId?.(stamp);
            const identity = model ? { ...link, vendor: 'local', model } : link;
            const engine: BfiTextEmbedder = model ? {
                async embed(texts, signal) {
                    // A cached native engine may still hold the old weights. Only a fresh host can bind a replacement.
                    resident ??= stamp;
                    const changed = () => new Error('Local embedding file changed. Reload the host to use the new model.');
                    if (resident !== stamp || options.stamp() !== stamp) throw changed();
                    const result = await options.engine.embed(texts, signal);
                    if (options.stamp() !== stamp) throw changed();
                    return result;
                },
            } : options.engine;
            return bonsaiPort(engine, identity, options.stated, (refusal) => {
                refusedStamp = stamp;
                options.report?.(refusal);
            }, options.onTruncated);
        },
        idle: options.idle,
        ...(options.report ? { report: options.report } : {}),
    });
    const refused = (): boolean => refusedStamp !== undefined && options.stamp() === refusedStamp;
    return {
        id: source.id,
        warm: () => !refused() && source.warm(),
        port: () => (refused() ? undefined : source.port()),
    };
}
