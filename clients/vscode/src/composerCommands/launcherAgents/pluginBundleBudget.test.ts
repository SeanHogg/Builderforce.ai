import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The launcher page downloads `out/bfwc/plugins/agents.js` on every `/launch` of an app with agents, so its size is budgeted.
 *
 * TARGET: 600 KB minified. The bundle was 1.7 MB unminified; `esbuild.mjs` now always minifies it, tree-shakes it and drops
 * legal comments. This test reads the BUILT file (run `node esbuild.mjs` first) and is skipped, by name, when it is not
 * built, so a checkout that has not built the extension still passes. Raise the budget only with a measured reason; the
 * biggest remaining cost is agent-env's in-process MCP server (`@seanhogg/builderforce-mcp/server`, the MCP SDK).
 */
const PLUGIN_BUNDLE_BUDGET_BYTES = 600 * 1024;

const BUNDLE = path.resolve(__dirname, "../../../out/bfwc/plugins/agents.js");
const built = fs.existsSync(BUNDLE);

describe("the agents plugin bundle size", () => {
  it("keeps the budget declared once, at the 600 KB target", () => {
    expect(PLUGIN_BUNDLE_BUDGET_BYTES).toBe(614_400);
  });

  it.skipIf(!built)(`regression: the built agents plugin stays within ${PLUGIN_BUNDLE_BUDGET_BYTES} bytes (skipped: ${BUNDLE} is not built; run the extension build)`, () => {
    expect(fs.statSync(BUNDLE).size).toBeLessThanOrEqual(PLUGIN_BUNDLE_BUDGET_BYTES);
  });

  it.skipIf(!built)("is minified: no legal comment banners and no indentation-heavy lines", () => {
    const text = fs.readFileSync(BUNDLE, "utf8");
    expect(text).not.toMatch(/\/\*!|@license|@preserve/);
    const lines = text.split("\n");
    expect(text.length / lines.length).toBeGreaterThan(80);
  });
});
