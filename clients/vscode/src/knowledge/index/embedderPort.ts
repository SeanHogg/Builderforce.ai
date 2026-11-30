/**
 * The editor's embedder for the knowledge index: the ONE declared chain
 * (`EMBEDDER_CHAIN`, `@seanhogg/builderforce-memory/knowledge`) on the `vscode` surface —
 * Bonsai 4B on `bfi`'s native addon (`hostBfi/runtime.ts` owns the engine and the model
 * file), through the shared source (`bonsaiEmbedderSource`) and chain (`resolveWarmEmbedder`).
 *
 * Judged the way the PreFetch logprob port judges its engine: the model is WARM only after an
 * idle pass has loaded it, never by loading one on a request's path. Its fingerprint carries the
 * model, the recipe revision, the width the engine measured, the pooling and the norm — a
 * different model or recipe is re-embedded on idle, never mixed. No native addon, no model
 * file, or a failed load ⇒ no embedder: the index serves exact + lexical and says so.
 *
 * No `vscode` import: the engine and the file stamp are handed in at activation.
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
} from "@builderforce/agent-tools/knowledge-index";

export interface EditorEmbedderConfig {
  /** The host's embedding engine, or null where it has none (no native addon). */
  engine(): BfiTextEmbedder | null;
  /** The model file as `<path>@<save time>`, or undefined when it is not cached. */
  stamp(): string | undefined;
  /** Told why the model could not load. */
  report?(error: unknown): void;
  /** The scheduler the load waits for; default the index's own debounce. Injected by tests. */
  idle?: IdleScheduler;
}

let config: EditorEmbedderConfig | undefined;
let source: WarmEmbedderSource | undefined;

/** Activation: where the engine and the model file come from. */
export function configureEditorEmbedder(next: EditorEmbedderConfig): void {
  config = next;
  source = undefined;
}

function bonsaiSource(): WarmEmbedderSource | undefined {
  if (!config) return undefined;
  const engine = config.engine();
  if (!engine) return undefined;
  // Its own idle scheduler: the index's coalescing one would drop a pending pass for it.
  source ??= bonsaiEmbedderSource({
    engine,
    stamp: () => config?.stamp(),
    idle: config.idle ?? debouncedIdle(KNOWLEDGE_IDLE_MS),
    ...(config.report ? { report: config.report } : {}),
  });
  return source;
}

/** The warm embedder right now; undefined ⇒ exact + lexical only. */
export function editorEmbedder(): Promise<EmbedderPort | undefined> {
  const bonsai = bonsaiSource();
  return resolveWarmEmbedder(bonsai ? [bonsai] : []);
}
