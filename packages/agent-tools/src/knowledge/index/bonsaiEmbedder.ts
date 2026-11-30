/**
 * The ONE embedder source for every host that runs `bfi`: the declared default link of the
 * chain (Bonsai 4B), over a host's embedding engine.
 *
 * The engine is brain-embedded's `createBfiEmbedder` (the native addon in the editor and the
 * agent runtime, the wasm in a page); it is taken structurally so this package imports
 * neither. The port's fingerprint is built from the declaration (`EMBEDDER_CHAIN`) and the
 * width and recipe the ENGINE returned — never from a constant here — so a store written
 * by another model, another recipe revision or another width is another fingerprint and is
 * re-embedded, not mixed. A recipe the engine reports that differs from the declaration is
 * refused: the declaration's `revision` is bumped together with the engine's recipe.
 */

import { EMBEDDER_CHAIN, declaredEmbedderFingerprint, type EmbedderDeclaration, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { IdleScheduler, WarmEmbedderSource } from './contract.js';
import { idleLoadedEmbedder } from './embedderChain.js';

/** What `createBfiEmbedder(...).embed` returns, structurally. */
export interface BfiEmbedResult {
    vectors: Float32Array[];
    dimensions: number;
    pooling: string;
    normalised: boolean;
    revision: string;
}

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

function checkRecipe(link: EmbedderDeclaration, got: BfiEmbedResult): void {
    if (got.pooling !== link.pooling || got.normalised !== link.normalised || got.revision !== link.revision) {
        throw new Error(
            `embedder ${link.id}: the engine's recipe (${got.pooling}, ${got.normalised ? 'l2' : 'raw'}, ${got.revision}) is not the declared one ` +
            `(${link.pooling}, ${link.normalised ? 'l2' : 'raw'}, ${link.revision}); bump the declaration's revision with the engine's`,
        );
    }
}

/**
 * The port over `engine`, its width learned by one probe embed. Throws when the engine's
 * recipe is not the declared one.
 */
export async function bonsaiPort(engine: BfiTextEmbedder, link: EmbedderDeclaration = defaultEmbedderLink()): Promise<EmbedderPort> {
    const probe = await engine.embed([DIMS_PROBE]);
    checkRecipe(link, probe);
    const dims = probe.dimensions;
    const fingerprint = declaredEmbedderFingerprint(link, dims);
    return {
        fingerprint,
        dims,
        async embed(texts) {
            const out = await engine.embed(texts);
            checkRecipe(link, out);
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
        load: () => bonsaiPort(options.engine, link),
        idle: options.idle,
        ...(options.report ? { report: options.report } : {}),
    });
}
