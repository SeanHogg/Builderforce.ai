/**
 * duplicateSyntax.ts - THE Node binding of the duplicate detector's tree-sitter port (`SyntaxParse`,
 * `@builderforce/code/duplicates`): every Node host (the duplicate check script, scan-codebase, the VS Code extension) binds the
 * port through this one helper, over the one loader `parseSource`. The VS Code bundle passes `wasmDir` (`out/tree-sitter`);
 * without it the wasms resolve from this package's installs (`treeSitterFiles.ts`). It also satisfies agent-tools'
 * `SourceTreeParse`, so a Node host binds the source performance checks' parser with it too.
 */

import type { SyntaxParse } from "../../duplicates/syntax/types.js";
import { parseSource } from "./node-tree-sitter.js";

export function duplicateSyntaxPort(opts: { wasmDir?: string } = {}): SyntaxParse {
  return (path, source, read) => parseSource(path, source, (root) => read(root), opts);
}
