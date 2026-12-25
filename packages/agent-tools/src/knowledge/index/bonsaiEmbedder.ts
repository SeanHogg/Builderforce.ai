/**
 * The ONE embedder source for every host that runs `bfi`: the declared default link of the
 * chain (Bonsai 4B), over a host's embedding engine.
 *
 * The engine is brain-embedded's `createBfiEmbedder` (the native addon in the editor and the
 * agent runtime, the wasm in a page); it is taken structurally so this package imports
 * neither. The port's fingerprint is built from the declaration (`EMBEDDER_CHAIN`) and the
 * width and recipe REVISION the ENGINE returned — never from a constant here — so a store written
 * by another model, another recipe revision or another width is another fingerprint and is
 * re-embedded, not mixed. A recipe the declaration does not accept is refused
 * (`embeddingRevisions.ts`), and so is any answer whose revision is not the one the engine
 * stated in its support record and gave at first.
 */

import { EMBEDDER_CHAIN, type EmbedderDeclaration, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { IdleScheduler, WarmEmbedderSource } from './contract.js';
import { idleLoadedEmbedder } from './embedderChain.js';
import { checkRecipe, engineVectorFingerprint, type EmbedRecipe } from './embeddingRevisions.js';

/** What `createBfiEmbedder(...).embed` returns, structurally. */
export interface BfiEmbedResult extends EmbedRecipe {
    vectors: Float32Array[];
    dimensions: number;
}

/** The revision the engine states (`engineEmbeddingRevision`); undefined where it cannot be asked. Rejects a refused recipe. */
export type StatedRevision = () => Promise<string | undefined>;

/** A host's embedding engine, structurally (`BfiEmbedder` of `@seanhogg/builderforce-brain-embedded/bfi`). */
export interface BfiTextEmbedder {
    embed(texts: readonly string[], signal?: AbortSignal): Promise<BfiEmbedResult>;
}

/** A fixed text whose embedding's length is the model's width. */
const DIMS_PROBE = 'dimensions';

/** The default link of the chain: the one model every `bfi` host embeds with. */
export function defaultEmbedderLink(): EmbedderDeclaration {
    return EMBEDDER_CHAIN[0]!;
}

/**
 * The port over `engine`, its width and revision learned by one probe embed. Throws when the
 * engine's recipe is not one the declaration accepts, or not the one it `stated`.
 */
export async function bonsaiPort(engine: BfiTextEmbedder, link: EmbedderDeclaration = defaultEmbedderLink(), stated?: StatedRevision): Promise<EmbedderPort> {
    const expected = await stated?.();
    const probe = await engine.embed([DIMS_PROBE]);
    checkRecipe(link, probe, expected);
    const dims = probe.dimensions;
    const revision = probe.revision;
    const fingerprint = engineVectorFingerprint(link, dims, revision);
    return {
        fingerprint,
        dims,
        async embed(texts) {
            const out = await engine.embed(texts);
            checkRecipe(link, out, revision);
            if (out.dimensions !== dims) throw new Error(`embedder ${link.id}: ${out.dimensions} dims, expected ${dims}`);
            if (out.vectors.length !== texts.length) throw new Error(`embedder ${link.id}: ${out.vectors.length} vectors for ${texts.length} texts`);
            return out.vectors;
        },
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
    link?: EmbedderDeclaration;
    stated?: StatedRevision;
}

/**
 * The source: cold until an idle pass has loaded the model, then warm. A new stamp (the file
 * was replaced) reloads it.
 */
export function bonsaiEmbedderSource(options: BonsaiEmbedderSourceOptions): WarmEmbedderSource {
    const link = options.link ?? defaultEmbedderLink();
    return idleLoadedEmbedder({
        id: link.id,
        stamp: options.stamp,
        load: () => bonsaiPort(options.engine, link, options.stated),
        idle: options.idle,
        ...(options.report ? { report: options.report } : {}),
    });
}
