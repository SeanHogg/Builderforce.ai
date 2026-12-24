import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** A source file's code with its comments removed (so a doc comment that names a global does not count). */
const codeOf = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

describe("the ONE event-loop lap's source", () => {
  it("regression: timeBudgetedYield names no bare setImmediate global (Worker TS2304)", () => {
    const code = codeOf("./timeBudgetedYield.ts");
    // Allowed: a property access (`globalThis….setImmediate`) and the property key of the typed globalThis lookup.
    const bare = code.replace(/\.\s*setImmediate\b/g, "").replace(/\bsetImmediate\s*\?\s*:/g, "");
    expect(bare).not.toMatch(/\bsetImmediate\b/);
    expect(code).toMatch(/globalThis as \{\s*setImmediate\?:/);
  });
});
