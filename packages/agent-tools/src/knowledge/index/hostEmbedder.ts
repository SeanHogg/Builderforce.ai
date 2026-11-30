/**
 * The ONE embedder entry for every host that runs `bfi` (the editor and the agent runtime):
 * the declared chain's default link (Bonsai 4B, `EMBEDDER_CHAIN`) over the host's embedding
 * engine, through the shared source (`bonsaiEmbedderSource`) and chain (`resolveWarmEmbedder`).
 *
 * A host calls {@link configureHostEmbedder} once with where its engine and its model file
 * come from; the indexes ask {@link hostEmbedder} per request. The model is WARM only after an
 * idle pass has loaded it, never by loading one on a request's path.
 *
 * No engine (no native addon on this machine) or no cached model file ⇒ no embedder: the index
 * serves exact + lexical and says so (`tiers`). It is never a silent skip: each reason is
 * handed to the host's `report` sink ONCE per configuration, as an Error whose message starts
 * with its code ({@link HOST_EMBEDDER_NO_ENGINE}, {@link HOST_EMBEDDER_NO_MODEL}).
 */

import type { EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { IdleScheduler, WarmEmbedderSource } from './contract.js';
import { bonsaiEmbedderSource, type BfiTextEmbedder } from './bonsaiEmbedder.js';
import { resolveWarmEmbedder } from './embedderChain.js';
import { KNOWLEDGE_IDLE_MS, debouncedIdle } from './idle.js';

/** The host has no native `bfi` engine (no addon for this platform, or it would not load). */
export const HOST_EMBEDDER_NO_ENGINE = 'embedder_no_native_bfi';
/** The engine is there, but the embedding model's file is not cached on this host. */
export const HOST_EMBEDDER_NO_MODEL = 'embedder_model_not_cached';

export interface HostEmbedderConfig {
    /** The host's embedding engine, or null where it has none (no native addon). */
    engine(): BfiTextEmbedder | null;
    /** The model file as `<path>@<save time>`, or undefined when it is not cached. */
    stamp(): string | undefined;
    /** Told why there is no embedder, and why a model load failed. */
    report?(error: unknown): void;
    /** The scheduler the load waits for; default the index's own debounce. Injected by tests. */
    idle?: IdleScheduler;
}

let config: HostEmbedderConfig | undefined;
let source: WarmEmbedderSource | undefined;
const told = new Set<string>();

/** Activation: where the engine and the model file come from. `undefined` clears it (tests). */
export function configureHostEmbedder(next: HostEmbedderConfig | undefined): void {
    config = next;
    source = undefined;
    told.clear();
}

/** Whether a host has configured its embedder yet. */
export function hostEmbedderConfigured(): boolean {
    return config !== undefined;
}

function tell(code: string, message: string): void {
    if (told.has(code)) return;
    told.add(code);
    try { config?.report?.(new Error(`${code}: ${message}`)); } catch { /* a failing sink must not break a search */ }
}

function bonsaiSource(): WarmEmbedderSource | undefined {
    if (!config) return undefined;
    const engine = config.engine();
    if (!engine) {
        tell(HOST_EMBEDDER_NO_ENGINE, 'no native bfi engine on this host; knowledge search serves exact + lexical only');
        return undefined;
    }
    // Its own idle scheduler: the index's coalescing one would drop a pending pass for it.
    source ??= bonsaiEmbedderSource({
        engine,
        stamp: () => {
            const stamp = config?.stamp();
            if (!stamp) tell(HOST_EMBEDDER_NO_MODEL, 'the embedding model file is not cached; knowledge search serves exact + lexical only');
            return stamp;
        },
        idle: config.idle ?? debouncedIdle(KNOWLEDGE_IDLE_MS),
        ...(config.report ? { report: config.report } : {}),
    });
    return source;
}

/** The warm embedder right now; undefined ⇒ exact + lexical only. */
export function hostEmbedder(): Promise<EmbedderPort | undefined> {
    const bonsai = bonsaiSource();
    return resolveWarmEmbedder(bonsai ? [bonsai] : []);
}
