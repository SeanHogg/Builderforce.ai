import { fileURLToPath } from "node:url";
import { BFI_EMBEDDER_MODULE } from "../src/agents/knowledge/index/bfiEmbedderModule.ts";

/**
 * The ONE file behind `BFI_EMBEDDER_MODULE` for this runtime: the embedder alone, not the whole `./bfi` entry, whose
 * loader and worker are for browsers (they import the wasm package, which the native addon replaces here).
 */
export const BFI_EMBEDDER_SOURCE = fileURLToPath(
  new URL("../../packages/brain-embedded/src/pageEngines/bfiEmbedder.ts", import.meta.url),
);

/**
 * Bundle the embedder from source. brain-embedded is a workspace package that npm does not have, so an import left in
 * the published bundle, or a dependency on it, makes the CLI uninstallable. No built dist is needed.
 */
export function bfiEmbedderResolve() {
  return {
    name: "builderforce-bfi-embedder-source",
    resolveId: {
      order: "pre" as const,
      handler: (source: string): string | null => (source === BFI_EMBEDDER_MODULE ? BFI_EMBEDDER_SOURCE : null),
    },
  };
}
