/**
 * PERF BUDGET (measured): the editor's duplicates measurement (`duplicatesResults` → run-delta `duplicatesAnalyze`, oxc for JS/TS,
 * the tree-sitter port for the rest) over a generated multi-language tree held in memory. Review 2026-12-23: a CLI run took 6m17s
 * on a multi-language repo, the host's measure loop never yielded while synchronous wasm parses and walks ran, and the C/C++ grammars
 * added ~5.4 MB of wasm to the VSIX. Budgets come from `perf-baseline.json`, judged with the same helpers as every other suite.
 *
 * Not gated: the one-time stall of the first measurement's oxc + grammar-wasm load (112-250 ms measured 2026-12-23); the
 * stall budget is judged on the warm measurement, which is what the run-delta per-file yield bounds.
 */

import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { TREE_SITTER_GRAMMAR_WASMS } from "@builderforce/code/parse/node";
import { memoryFingerprintCache } from "@builderforce/run-delta";
import { failedBudgets, formatBudgetTable, judgeBudgets } from "../../diagnostics/perfBaseline";
import { perfBaselineForTests } from "../../diagnostics/perfBaseline.test-util";
import { multiLanguageTree } from "./duplicates.perfFixture";
import type { RunContext } from "./sideContext";

vi.mock("../../host/hostLog", () => ({ hostLog: vi.fn() }));

const { duplicatesResults } = await import("./duplicatesTier");

const HEARTBEAT_MS = 5;

function contextOf(texts: Record<string, string>): RunContext {
  return { universe: Object.keys(texts), ignored: [], textOf: async (_side: string, rel: string) => texts[rel] } as unknown as RunContext;
}

/** Runs `work` under a heartbeat timer; the longest gap between beats beyond the interval is the longest event-loop block. */
async function withStallMeter<T>(work: () => Promise<T>): Promise<{ value: T; maxStallMs: number; wallMs: number }> {
  let last = performance.now();
  let maxStallMs = 0;
  const beat = setInterval(() => {
    const now = performance.now();
    maxStallMs = Math.max(maxStallMs, now - last - HEARTBEAT_MS);
    last = now;
  }, HEARTBEAT_MS);
  const started = performance.now();
  try {
    const value = await work();
    const end = performance.now();
    maxStallMs = Math.max(maxStallMs, end - last - HEARTBEAT_MS);
    return { value, maxStallMs, wallMs: end - started };
  } finally {
    clearInterval(beat);
  }
}

/** The grammar wasms the bundle copies (esbuild.mjs `copyTreeSitterWasm`), resolved from packages/code exactly as it does. */
function grammarWasmBytes(): number {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const codePackage = path.resolve(here, "../../../../../packages/code/package.json");
  const grammarDir = path.join(path.dirname(createRequire(codePackage).resolve("tree-sitter-wasms/package.json")), "out");
  return TREE_SITTER_GRAMMAR_WASMS.reduce((sum, file) => sum + fs.statSync(path.join(grammarDir, file)).size, 0);
}

describe("regression: the duplicates measurement stays within its perf budgets", () => {
  it("a multi-language measurement never blocks the event loop past duplicatesMaxStallMs and finishes within duplicatesMultiLanguageMs", async () => {
    const texts = multiLanguageTree();
    const changed = Object.keys(texts).filter((file) => file !== "package.json");
    const measureOnce = () => withStallMeter(() =>
      duplicatesResults(contextOf(texts), changed, new AbortController().signal, memoryFingerprintCache(1000)));
    // Cold: the first measurement loads oxc and every grammar wasm (a one-time host cost), so its WALL time is gated.
    const cold = await measureOnce();
    // Warm (grammars loaded, a fresh fingerprint cache so every file is parsed again): the measure loop's own longest block is gated.
    const warm = await measureOnce();
    for (const { value } of [cold, warm]) {
      expect(value.after.status).toBe("ok");
      expect(value.after.languages).toEqual(expect.arrayContaining(["js", "rust", "python", "go", "c", "cpp"]));
      expect(value.after.findings.length).toBeGreaterThan(0);
    }
    const rows = judgeBudgets(perfBaselineForTests(), { duplicatesMaxStallMs: warm.maxStallMs, duplicatesMultiLanguageMs: cold.wallMs });
    console.log(formatBudgetTable(rows));
    expect(failedBudgets(rows)).toEqual([]);
  }, 60_000);

  it("the shipped grammar wasms stay within wasmGrammarBytes", () => {
    const rows = judgeBudgets(perfBaselineForTests(), { wasmGrammarBytes: grammarWasmBytes() });
    console.log(formatBudgetTable(rows));
    expect(failedBudgets(rows)).toEqual([]);
  });
});
