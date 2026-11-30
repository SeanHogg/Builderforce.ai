/**
 * On-prem's embedder for the knowledge index and the workspace code index: the ONE declared
 * chain (`EMBEDDER_CHAIN`, `@seanhogg/builderforce-memory/knowledge`) on the `agent-runtime`
 * surface — Bonsai 4B on `bfi`, through the shared source (`bonsaiEmbedderSource`) and chain
 * (`resolveWarmEmbedder`). The per-host Evermind, Ollama and BGE embedders this file and
 * `onPremCodeEmbedder.ts` used to hold are gone: one model, one fingerprint policy.
 *
 * This runtime does not package the native `bfi` addon (`@seanhogg/bfi-node` ships a binary
 * per platform, and this package is published without one), so it registers no engine of its
 * own: a host that does — the Builderforce Desktop service, a deployment that installs the
 * addon — hands it in with {@link configureOnPremEmbedder}. Until then there is no embedder,
 * and both indexes serve exact + lexical and say so (`tiers`).
 */

import type { EmbedderPort } from "@seanhogg/builderforce-memory/knowledge";
import {
  KNOWLEDGE_IDLE_MS,
  bonsaiEmbedderSource,
  debouncedIdle,
  resolveWarmEmbedder,
  type BfiTextEmbedder,
  type IdleScheduler,
  type WarmEmbedderSource,
} from "@builderforce/agent-tools/knowledge-index.js";
import { logDebug } from "../../../logger.js";

export interface OnPremEmbedderConfig {
  /** The host's embedding engine (`createBfiEmbedder` over `@seanhogg/bfi-node`). */
  engine: BfiTextEmbedder;
  /** The model file as `<path>@<save time>`, or undefined when it is not cached. */
  stamp(): string | undefined;
  /** The scheduler the load waits for; default the index's own debounce. Injected by tests. */
  idle?: IdleScheduler;
}

let source: WarmEmbedderSource | undefined;

/** A host that runs `bfi` natively registers its embedding engine and the model file's stamp. */
export function configureOnPremEmbedder(config: OnPremEmbedderConfig | undefined): void {
  source = config
    ? bonsaiEmbedderSource({
        engine: config.engine,
        stamp: config.stamp,
        // Its own idle scheduler: the index's coalescing one would drop a pending pass for it.
        idle: config.idle ?? debouncedIdle(KNOWLEDGE_IDLE_MS, (e) => logDebug(`[knowledge-index] embedder idle pass failed: ${String(e)}`)),
        report: (e) => logDebug(`[knowledge-index] embedder could not load: ${String(e)}`),
      })
    : undefined;
}

/** The warm embedder right now; undefined ⇒ exact + lexical only. */
export function onPremEmbedder(): Promise<EmbedderPort | undefined> {
  return resolveWarmEmbedder(source ? [source] : []);
}
