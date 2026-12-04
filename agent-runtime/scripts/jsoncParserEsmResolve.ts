import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const JSONC_PARSER = "jsonc-parser";

/** The ESM entry (its `module` field) of the jsonc-parser install the importer resolves. */
export function jsoncParserEsmEntry(importer: string): string {
  // jsonc-parser has no `exports` map, so its package.json resolves directly.
  const manifest = createRequire(importer).resolve(`${JSONC_PARSER}/package.json`);
  return join(dirname(manifest), "lib", "esm", "main.js");
}

/**
 * Bundle `jsonc-parser` from its ESM build. On `platform: "node"` the bundler reads `main`, a UMD
 * wrapper that does `require("./impl/format")` at RUNTIME; those relative requires stay unbundled,
 * so the packed CLI dies with `Cannot find module './impl/format'`. Narrow on purpose (same fix as
 * clients/vscode/esbuild.mjs): no other package's main-field resolution changes. Resolved from the
 * importer, so whichever node_modules copy it sees (builderforce-mcp's) is used.
 */
export const jsoncParserEsmResolve = {
  name: "jsonc-parser-esm",
  resolveId(source: string, importer: string | undefined) {
    if (source !== JSONC_PARSER || !importer) {
      return null;
    }
    return jsoncParserEsmEntry(importer);
  },
};
