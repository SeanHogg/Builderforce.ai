/**
 * A host's embedding engine and the model file it reads, resolved ONE way for the editor and
 * the agent runtime: the declared chain's default link (Bonsai 4B), named by the
 * local-inference catalog row that says which file holds it, served from the host's file
 * store over the host's native addon, on its own CPU engine.
 *
 * The engine adapter (`createBfiEmbedder` of brain-embedded's `/bfi`) is handed in: this
 * package cannot import brain-embedded. The engine is never the wasm: its decode would run on
 * the host's own thread.
 */

import type { EmbedderDeclaration } from '@seanhogg/builderforce-memory/knowledge';
import { formatLocalModelRef } from '@seanhogg/builderforce-local-inference';
import type { HfModelStore } from '@seanhogg/builderforce-local-inference/model-store';
import { defaultEmbedderLink, type BfiTextEmbedder } from '../knowledge/index/bonsaiEmbedder.js';
import { generalEmbedderLink } from '../knowledge/index/nativeEmbedders.js';
import { engineEmbeddingRevision } from '../knowledge/index/embeddingRevisions.js';
import { suppliedFileStamp } from './pinnedFile.js';
import { modelFileStamp } from './modelFiles.js';

/** What `createBfiEmbedder` takes, with the host's module type `M` left open. */
export interface BfiEmbedderFactoryOptions<M> {
    loadBfi: () => Promise<M>;
    store: Pick<HfModelStore, 'status' | 'open'>;
    /** The model's id in the local-inference catalog, from the declared chain. */
    model: string;
}

export interface EmbeddingHostOptions<M, E extends BfiTextEmbedder & { dispose(): void }> {
    /** The native engine module, or null where the host has none. Called on first need only. */
    native: () => M | null;
    store: Pick<HfModelStore, 'status' | 'open'>;
    /** The directory the store reads (where the model file lands). */
    modelDir: string;
    /** `createBfiEmbedder` of `@seanhogg/builderforce-brain-embedded/bfi`. */
    createEmbedder: (options: BfiEmbedderFactoryOptions<M>) => E;
    /** The chain link to run; default the declared default (Bonsai). */
    link?: EmbedderDeclaration;
    /** A user-supplied model file the host loads in place of the catalog file in `modelDir`. */
    modelFile?: string;
}

export interface EmbeddingHost<E> {
    /** The embedding engine over the native addon, or null where the host has no addon. */
    embedder(): E | null;
    /** The model's cached file as `<path>@<save time>`, or undefined when it is not cached. */
    stamp(): string | undefined;
    /** The recipe revision the addon's support record states (`engineEmbeddingRevision`); undefined where there is no addon. */
    revision(): Promise<string | undefined>;
    dispose(): void;
}

/** The addon's support record: compile-time constants and this machine's devices, read without a loaded model. */
interface SupportingModule {
    BfiEngine?: { support?(): Promise<object> };
}

export function createEmbeddingHost<M, E extends BfiTextEmbedder & { dispose(): void }>(
    options: EmbeddingHostOptions<M, E>,
): EmbeddingHost<E> {
    const link = options.link ?? (options.modelFile ? generalEmbedderLink() : defaultEmbedderLink());
    const ref = formatLocalModelRef('bfi', link.model);
    let embedder: E | null | undefined;
    let stated: string | undefined;
    return {
        embedder() {
            if (embedder !== undefined) return embedder;
            const native = options.native();
            embedder = native ? options.createEmbedder({ loadBfi: async () => native, store: options.store, model: link.model }) : null;
            return embedder;
        },
        async revision() {
            const engine = (options.native() as SupportingModule | null)?.BfiEngine;
            // The recipe is compiled into the addon, so one answer holds for the process; a failed read is asked again.
            return (stated ??= engineEmbeddingRevision(await engine?.support?.(), link));
        },
        stamp: () => (options.modelFile ? suppliedFileStamp(options.modelFile) : modelFileStamp(options.modelDir, ref)),
        dispose() {
            embedder?.dispose();
            embedder = undefined;
        },
    };
}
