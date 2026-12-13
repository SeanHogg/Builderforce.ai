import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/** The relative modules `file` (beside this test) imports. */
const importsOf = (file: string): string[] =>
  [...readFileSync(new URL(`./${file}`, import.meta.url), "utf8").matchAll(/^(?:import|export)\b[^;]*?from\s+["'](\.\/[^"']+)["']/gm)].map((m) => m[1]!);

describe("the line-scan constants", () => {
  it("regression: ID and MAX_SCANNED_LINE live in a LEAF module, so callScan -> codeMask -> symbols -> callbackOwners cannot loop back", () => {
    expect(importsOf("scanConstants.ts")).toEqual([]);
    for (const file of ["callbackOwners.ts", "symbolImports.ts", "symbolRelations.ts", "callScan.ts"]) {
      expect(importsOf(file)).toContain("./scanConstants.js");
    }
    expect(importsOf("callbackOwners.ts")).not.toContain("./callScan.js");
    expect(importsOf("symbolImports.ts")).not.toContain("./callScan.js");
  });

  it("regression: the duplicate detector's entry loads first in a fresh module graph without throwing", async () => {
    vi.resetModules();
    await expect(import("../duplicates/index.js")).resolves.toHaveProperty("DETECTOR_VERSION");
  });
});
