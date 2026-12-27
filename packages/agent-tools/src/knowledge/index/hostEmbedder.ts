/**
 * The ONE embedder entry for every host that runs `bfi` (the editor and the agent runtime):
 * the native chain's default link (or the general recipe for a supplied file) over the host's embedding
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
/** The embedder changed, so an index is embedding its cards again; exact + lexical only until it ends (`embedderRebuild.ts`). */
export const HOST_EMBEDDER_REBUILDING = 'embedder_rebuild_running';
/** That rebuild ended: the index searches by vector again. */
export const HOST_EMBEDDER_REBUILT = 'embedder_rebuild_done';
/** The stored vectors are a newer embedding revision's than this host's engine: they are kept, and this host does not use them. */
export const HOST_EMBEDDER_OLDER_ENGINE = 'embedder_older_than_index';
/** The engine's embedding recipe could not be read, or is not one this app accepts. */
export const HOST_EMBEDDER_RECIPE_REFUSED = 'embedder_recipe_refused';

export interface HostEmbedderConfig {
    /** The host's embedding engine, or null where it has none (no native addon). */
    engine(): BfiTextEmbedder | null;
    /** The model file as `<path>@<save time>`, or undefined when it is not cached. */
    stamp(): string | undefined;
    /**
     * The recipe revision the engine states (`createEmbeddingHost(...).revision`): undefined where it cannot be asked (no
     * addon), a rejection where its recipe is refused. It labels vectors; it never says that the engine can embed.
     */
    revision?(): Promise<string | undefined>;
    /** Told why there is no embedder, and why a model load failed. */
    report?(error: unknown): void;
    /** A supplied model has its own identity even when it uses the catalog recipe. */
    localModelId?(stamp: string): string;
    /** First text over the engine limit in this load, including queries. */
    onTruncated?(): void;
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

/** Hands `reason` to the host's `report` sink: the one place a user reads why vector search is off, or when it is back. */
export function reportHostEmbedder(reason: Error): void {
    try { config?.report?.(reason); } catch (error) { console.warn('[knowledge-index] report failed', error); }
}

function tell(code: string, message: string): void {
    if (told.has(code)) return;
    told.add(code);
    reportHostEmbedder(new Error(`${code}: ${message}`));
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
        stated: async () => config?.revision?.(),
        ...(config.localModelId ? { localModelId: config.localModelId } : {}),
        ...(config.onTruncated ? { onTruncated: config.onTruncated } : {}),
        ...(config.report ? { report: config.report } : {}),
    });
    return source;
}

/**
 * The revision of the vectors this host's engine makes, for a store that keys them itself (the agent runtime's memory
 * index); undefined ⇒ unknown, so nothing may be labelled. A refused recipe is reported once and reads as unknown.
 */
export async function hostEmbeddingRevision(): Promise<string | undefined> {
    try {
        return await config?.revision?.();
    } catch (e) {
        tell(HOST_EMBEDDER_RECIPE_REFUSED, e instanceof Error ? e.message : String(e));
        return undefined;
    }
}

/** The warm embedder right now; undefined ⇒ exact + lexical only. */
export function hostEmbedder(): Promise<EmbedderPort | undefined> {
    const bonsai = bonsaiSource();
    return resolveWarmEmbedder(bonsai ? [bonsai] : []);
}
