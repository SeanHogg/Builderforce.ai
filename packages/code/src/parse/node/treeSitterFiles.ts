/**
 * Where the installed tree-sitter wasm files are, resolved from packages/code (Node-only). The ONE reader of the grammar
 * source map (`TREE_SITTER_GRAMMAR_SOURCES` in `../grammars.ts`): the loader (`wasmLoader.ts`), both bundlers
 * (`clients/vscode/esbuild.mjs`, `agent-runtime/scripts/copy-tree-sitter-wasm.ts`) and the VSIX wasm-size budget test call it,
 * so a grammar that moves to another package is one row of data, never a branch in a copier.
 */

import { createRequire } from "node:module";
import * as path from "node:path";
import { grammarSourceOf, TREE_SITTER_GRAMMAR_WASMS, TREE_SITTER_RUNTIME_WASM } from "../grammars.js";

export interface TreeSitterFiles {
  /** The web-tree-sitter runtime wasm. */
  runtime: string;
  /** The absolute path of one grammar wasm (`tree-sitter-rust.wasm`). */
  grammar(wasm: string): string;
}

/**
 * The installed runtime and grammar files. `codeRoot` is packages/code's directory (a bundler passes it; the loader derives
 * it from its own module URL). Throws when a package the source map names is not installed, so a caller decides once
 * whether tree-sitter is available.
 */
export function installedTreeSitterFiles(codeRoot: string): TreeSitterFiles {
  const req = createRequire(path.join(codeRoot, "package.json"));
  const roots = new Map<string, string>();
  const rootOf = (pkg: string | null): string => {
    if (pkg === null) return codeRoot;
    let root = roots.get(pkg);
    if (root === undefined) {
      root = path.dirname(req.resolve(`${pkg}/package.json`));
      roots.set(pkg, root);
    }
    return root;
  };
  // Resolve every package up front: a missing one throws here, not on the first parse.
  for (const wasm of TREE_SITTER_GRAMMAR_WASMS) rootOf(grammarSourceOf(wasm).package);
  return {
    runtime: path.join(path.dirname(req.resolve("web-tree-sitter")), TREE_SITTER_RUNTIME_WASM),
    grammar: (wasm) => {
      const source = grammarSourceOf(wasm);
      return path.join(rootOf(source.package), source.dir, wasm);
    },
  };
}
