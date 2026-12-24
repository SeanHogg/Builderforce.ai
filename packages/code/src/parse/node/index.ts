/**
 * `@builderforce/code/parse/node` - the tree-sitter extractor (web-tree-sitter WASM, loaded
 * from disk). The ONLY Node-only subpath of this package; everything else is Worker-safe.
 */

export * from "../grammars.js";
export type { TreeSitterNode } from "./wasmLoader.js";
export * from "./node-tree-sitter.js";
export * from "./retryingLoad.js";
export * from "./duplicateSyntax.js";
export { installedTreeSitterFiles, type TreeSitterFiles } from "./treeSitterFiles.js";
