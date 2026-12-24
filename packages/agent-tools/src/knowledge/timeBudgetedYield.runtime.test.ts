import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { createTimeBudgetedYield, yieldToEventLoop } from "./timeBudgetedYield.js";

/** The global seen as a runtime that may or may not have an immediate (a Cloudflare Worker has none). */
const host = globalThis as { setImmediate?: unknown };

describe("yieldToEventLoop", () => {
  it("resolves through the runtime's setImmediate when it has one", async () => {
    const original = host.setImmediate;
    const stub = vi.fn((cb: () => void) => { cb(); });
    host.setImmediate = stub;
    try {
      await yieldToEventLoop();
      expect(stub).toHaveBeenCalledTimes(1);
    } finally {
      host.setImmediate = original;
    }
  });

  it("resolves through a 0 ms timer when globalThis.setImmediate is undefined", async () => {
    const original = host.setImmediate;
    const timer = vi.spyOn(globalThis, "setTimeout");
    delete host.setImmediate;
    try {
      await yieldToEventLoop();
      expect(timer).toHaveBeenCalledWith(expect.any(Function), 0);
    } finally {
      host.setImmediate = original;
      timer.mockRestore();
    }
  });

  it("is the default yield of createTimeBudgetedYield", async () => {
    const original = host.setImmediate;
    const stub = vi.fn((cb: () => void) => { cb(); });
    host.setImmediate = stub;
    try {
      await createTimeBudgetedYield({ budgetMs: 0 })();
      expect(stub).toHaveBeenCalledTimes(1);
    } finally {
      host.setImmediate = original;
    }
  });
});

/** A source file's code with its comments removed (so a doc comment that names a global does not count). */
const codeOf = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/** A hand-rolled event-loop lap: a promise resolved by an immediate or a 0 ms timer. */
const HAND_ROLLED_LAP = /new Promise[^;]*(setImmediate|setTimeout\(\s*\w+\s*,\s*0\s*\))/;

describe("the ONE event-loop lap", () => {
  it("regression: timeBudgetedYield names no bare setImmediate global (Worker TS2304)", () => {
    const code = codeOf("../../../code/src/schedule/timeBudgetedYield.ts");
    // Allowed: a property access (`globalThis….setImmediate`) and the property key of the typed globalThis lookup.
    const bare = code.replace(/\.\s*setImmediate\b/g, "").replace(/\bsetImmediate\s*\?\s*:/g, "");
    expect(bare).not.toMatch(/\bsetImmediate\b/);
    expect(code).toMatch(/globalThis as \{\s*setImmediate\?:/);
  });

  it("regression: mapYielding and the legacy migration use the shared lap, not a hand-rolled one", () => {
    const yieldLoop = codeOf("./yieldLoop.ts");
    const legacyMigration = codeOf("../node-knowledge/legacyMigration.ts");
    expect(yieldLoop).not.toMatch(HAND_ROLLED_LAP);
    expect(yieldLoop).not.toMatch(/new Promise/);
    expect(yieldLoop).not.toMatch(/\bsetImmediate\b|\bsetTimeout\b/);
    expect(yieldLoop).toMatch(/import \{ createTimeBudgetedYield \} from '\.\/timeBudgetedYield\.js'/);
    expect(legacyMigration).not.toMatch(HAND_ROLLED_LAP);
    expect(legacyMigration).not.toMatch(/\bsetImmediate\b/);
    expect(legacyMigration).toMatch(/import \{ yieldToEventLoop \} from '\.\.\/knowledge\/timeBudgetedYield\.js'/);
  });
});
