import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { configureExtractPool, disposeExtractPool, EXTRACT_WORKER_FILE, extractWorkspaceSymbols, reviewParallelism } from "./extractPoolHost";

it("regression: a file-backed scan on a one-worker host sends workspace symbols to the extraction worker", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bf-symbol-worker-"));
  try {
    await mkdir(join(dir, "out"));
    await writeFile(join(dir, "out", EXTRACT_WORKER_FILE), `
      const { parentPort, isMainThread } = require("node:worker_threads");
      parentPort.postMessage({ ready: true });
      parentPort.on("message", ({ id, job }) => {
        const name = isMainThread ? "wrong-thread" : job.doc.content.text;
        parentPort.postMessage({ id, result: { extracted: [], symbols: [{ name, kind: "function", line: 1, exported: true }] } });
      });
    `);
    configureExtractPool(dir, () => 1);
    expect(reviewParallelism(undefined, dir)).toMatchObject({ concurrency: 1, deferRead: true });
    expect(await extractWorkspaceSymbols("index.ts", "from worker")).toEqual([{ name: "from worker", kind: "function", line: 1, exported: true }]);
  } finally {
    disposeExtractPool();
    configureExtractPool("");
    await rm(dir, { recursive: true, force: true });
  }
});

it("the same symbol handler returns definitions when the worker bundle is unavailable", async () => {
  configureExtractPool("");
  const symbols = await extractWorkspaceSymbols("index.ts", "export function sample() {}");
  expect(symbols).toContainEqual(expect.objectContaining({ name: "sample", kind: "function" }));
});
