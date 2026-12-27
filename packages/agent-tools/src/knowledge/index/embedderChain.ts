/**
 * The host's embedder for the knowledge index, over the DECLARED chain
 * (`EMBEDDER_CHAIN` in `@seanhogg/builderforce-memory/knowledge`): the first link whose
 * source is warm right now. The chain is data — which models, in which order, on which
 * surface — and this module only walks it. None warm ⇒ no embedder: the index serves
 * exact + lexical and says so (`tiers`), and never mixes vectors of two fingerprints.
 *
 * Nothing here loads a model on a request's path. A source is warm only while its host
 * already holds one; a model the host merely has ON DISK is loaded on idle first
 * ({@link idleLoadedEmbedder}) and reads cold until it is.
 */

import type { EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import { nativeEmbedderChain } from './nativeEmbedders.js';
import type { IdleScheduler, WarmEmbedderSource } from './contract.js';

/** The chain's link ids, in the order the declaration fixes. */
export const EMBEDDER_ORDER: ReadonlyArray<string> = nativeEmbedderChain().map((link) => link.id);

/** The first warm source's port, in {@link EMBEDDER_ORDER}; undefined when none is warm. */
export async function resolveWarmEmbedder(sources: readonly WarmEmbedderSource[]): Promise<EmbedderPort | undefined> {
    // A source the declaration does not name sorts last (it is never preferred over a declared one).
    const rank = (id: string): number => {
        const at = EMBEDDER_ORDER.indexOf(id);
        return at < 0 ? EMBEDDER_ORDER.length : at;
    };
    const ordered = [...sources].sort((a, b) => rank(a.id) - rank(b.id));
    for (const source of ordered) {
        let warm = false;
        try { warm = source.warm(); } catch { warm = false; }
        if (!warm) continue;
        const port = await Promise.resolve(source.port()).catch(() => undefined);
        if (port && port.dims > 0 && port.fingerprint) return port;
    }
    return undefined;
}

export interface IdleLoadedEmbedderOptions {
    id: WarmEmbedderSource['id'];
    /**
     * The model on disk NOW, as a stamp (its path and save time), or undefined when none
     * is present. Cheap — it never loads anything. A new stamp (the file was replaced)
     * drops the loaded port: its vectors are another fingerprint's.
     */
    stamp(): string | undefined;
    /** Load the model the stamp names — run only on idle. Undefined ⇒ it cannot embed. */
    load(stamp: string): Promise<EmbedderPort | undefined>;
    /** The scheduler the load waits for. Its OWN — a coalescing scheduler shared with the
     *  index would let the load replace the index's pending idle pass. */
    idle: IdleScheduler;
    /** Told why a load failed (the source then stays cold for that stamp). */
    report?: (error: unknown) => void;
}

/**
 * A source over a model the host has on disk but does not hold: cold until it is loaded,
 * and loaded only on idle — `warm()` reading cold is what asks for the load, so a request
 * never waits on it. One load per stamp: a stamp that failed to load is not retried until
 * the model on disk changes.
 */
export function idleLoadedEmbedder(options: IdleLoadedEmbedderOptions): WarmEmbedderSource {
    let loaded: { stamp: string; port: EmbedderPort } | undefined;
    let attempted: string | undefined;
    const current = (): EmbedderPort | undefined => {
        let stamp: string | undefined;
        try { stamp = options.stamp(); } catch { stamp = undefined; }
        if (!stamp) {
            loaded = undefined;
            return undefined;
        }
        if (loaded?.stamp === stamp) return loaded.port;
        loaded = undefined;
        if (attempted !== stamp) {
            attempted = stamp;
            options.idle(async () => {
                const port = await options.load(stamp).catch((error: unknown) => {
                    options.report?.(error);
                    return undefined;
                });
                if (port && port.dims > 0 && port.fingerprint) loaded = { stamp, port };
            });
        }
        return undefined;
    };
    return {
        id: options.id,
        warm: () => current() !== undefined,
        port: () => current(),
    };
}
