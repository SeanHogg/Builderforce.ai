/**
 * TEST SUPPORT, not a production export: the version tests (`parse/grammars.test.ts`, agent-tools' `node-file-facts.test.ts`)
 * hold the grammar version constants to what is installed. Exported only as `@builderforce/code/parse/node/testing`.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * The version of `pkg` as installed for the module at `from` (a file URL or path): its own `package.json` where the package
 * exports it, else the one beside the resolved entry (web-tree-sitter ≥0.25 does not export it; @repomix/tree-sitter-wasms has
 * no resolvable entry).
 */
export function installedPackageVersion(from: string, pkg: string): string {
  const req = createRequire(from);
  let manifest: string;
  try {
    manifest = req.resolve(`${pkg}/package.json`);
  } catch (notExported) {
    // Not exported: the entry's directory holds it. When the entry does not resolve either, both causes are reported.
    try {
      manifest = path.join(path.dirname(req.resolve(pkg)), "package.json");
    } catch (noEntry) {
      throw new AggregateError([notExported, noEntry], `${pkg}: neither its package.json nor its entry resolves from ${from}`);
    }
  }
  return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string }).version;
}
