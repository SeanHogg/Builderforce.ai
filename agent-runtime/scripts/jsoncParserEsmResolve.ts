import { packageEsmEntry, packageEsmEntryResolve } from "./packageEsmEntryResolve.ts";

const JSONC_PARSER = "jsonc-parser";

/** The ESM entry (its `module` field) of the jsonc-parser install the importer resolves. */
export function jsoncParserEsmEntry(importer: string): string {
  return packageEsmEntry(JSONC_PARSER, importer);
}

/**
 * Bundle `jsonc-parser` from its ESM build. On `platform: "node"` the bundler reads `main`, a UMD
 * wrapper that does `require("./impl/format")` at RUNTIME; those relative requires stay unbundled,
 * so the packed CLI dies with `Cannot find module './impl/format'`. Narrow on purpose (same fix as
 * clients/vscode/esbuild.mjs): no other package's main-field resolution changes. Resolved from the
 * importer, so whichever node_modules copy it sees (builderforce-mcp's) is used.
 */
export const jsoncParserEsmResolve = packageEsmEntryResolve("jsonc-parser-esm", [JSONC_PARSER]);
