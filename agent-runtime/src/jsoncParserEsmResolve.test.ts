import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { jsoncParserEsmEntry, jsoncParserEsmResolve } from "../scripts/jsoncParserEsmResolve.ts";

// The real importer whose `jsonc-parser` the CLI bundle inlines.
const importer = fileURLToPath(
  new URL("../../packages/builderforce-mcp/src/config.ts", import.meta.url),
);

describe("jsoncParserEsmResolve", () => {
  it("resolves jsonc-parser to an ESM build with no runtime requires", () => {
    const entry = jsoncParserEsmEntry(importer);

    expect(entry.replaceAll("\\", "/")).toMatch(/\/jsonc-parser\/lib\/esm\/main\.js$/);
    expect(existsSync(entry)).toBe(true);
    expect(readFileSync(entry, "utf8")).not.toContain("require(");
    expect(jsoncParserEsmResolve.resolveId("jsonc-parser", importer)).toBe(entry);
  });

  it("leaves every other resolution to the bundler", () => {
    expect(jsoncParserEsmResolve.resolveId("jsonc-parser", undefined)).toBeNull();
    expect(jsoncParserEsmResolve.resolveId("other", importer)).toBeNull();
  });
});
