import { expect, it, vi } from "vitest";
import { analyzeRunDeltaTool as tool, type RunDeltaPort } from "./analyzeRunDeltaTool.js";
import { buildCoreToolRegistry } from "./core-tools.js";
import { REGISTERED_TOOLS } from "./tool-mutation.js";
import { toolSideEffect } from "./tool-side-effect.js";

const ctx = (runDelta?: RunDeltaPort, signal?: AbortSignal) => ({ runDelta, signal }) as never;
const file = { path: "src/file.ts", before: null, after: "" };

it("registers read-only source comparison on core hosts", async () => {
  expect(tool.requires).toEqual(["source.compare"]);
  expect(toolSideEffect(tool.name)).toBe("read");
  expect(REGISTERED_TOOLS).toContain(tool);
  expect(buildCoreToolRegistry().has(tool.name)).toBe(true);
  expect((await tool.execute({ files: [file] }, ctx())).data.ok).toBe(true);
});

it("rejects invalid, duplicate and oversized input before running the engine", async () => {
  const run = vi.fn();
  for (const files of [[], [file, { ...file, path: "src\\file.ts" }], [{ ...file, path: "../x" }],
    [{ ...file, after: null }], [{ ...file, before: 1 }], [{ ...file, after: "x".repeat(1_000_001) }]]) {
    expect((await tool.execute({ files }, ctx(run))).data.status).toBe("invalid");
  }
  expect(run).not.toHaveBeenCalled();
});

it("honors cancellation and keeps analyzer exceptions out of the output", async () => {
  const run = vi.fn(async () => { throw new Error("private source"); });
  const controller = new AbortController();
  controller.abort();
  await expect(tool.execute({ files: [file] }, ctx(run, controller.signal))).rejects.toThrow();
  expect(run).not.toHaveBeenCalled();
  const result = await tool.execute({ files: [file] }, ctx(run));
  expect(result.data.status).toBe("failed");
  expect(JSON.stringify(result)).not.toContain("private source");
});
