/**
 * What the runtime uses of brain-embedded's `./bfi` entry. Declared here because that package's own types are build
 * output: agent-runtime type-checks without its dist. The typecheck of clients/vscode holds the real function to it, where
 * src/hostBfi/runtime.ts passes `createBfiEmbedder` to the same `createEmbeddingHost`.
 */
declare module "@seanhogg/builderforce-brain-embedded/bfi" {
  import type { BfiTextEmbedder } from "@builderforce/agent-tools/knowledge-index.js";
  import type { BfiEmbedderFactoryOptions } from "@builderforce/agent-tools/node-bfi-host";

  export function createBfiEmbedder<M>(options: BfiEmbedderFactoryOptions<M>): BfiTextEmbedder & { dispose(): void };
}
