import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fileAnalyzerCache } from "./analyzerCache";

let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "bf-l3-verdicts-")); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe("the L3 store's failure verdicts", () => {
  it("round-trips a verdict by key", async () => {
    const cache = fileAnalyzerCache(root);
    expect(await cache.verdicts!.get("k1")).toBeUndefined();
    await cache.verdicts!.put("k1", { status: "failed", error: "No JSON report in analyzer output" });
    expect(await cache.verdicts!.get("k1")).toEqual({ status: "failed", error: "No JSON report in analyzer output" });
  });

  it("regression: a verdict is never served as a result, so the run delta cannot read a failure as an analysis", async () => {
    const cache = fileAnalyzerCache(root);
    await cache.verdicts!.put("k1", { status: "failed", error: "boom" });
    expect(await cache.get("k1", "knip")).toBeUndefined();
  });

  it("an unreadable or malformed verdict is a miss", async () => {
    const cache = fileAnalyzerCache(root);
    await cache.verdicts!.put("k1", { status: "failed", error: "x" });
    const dir = path.join(root, ".builderforce", "cache", "run-delta-analyzers");
    await fs.writeFile(path.join(dir, "k1.failed.json"), "{not json", "utf8");
    expect(await cache.verdicts!.get("k1")).toBeUndefined();
  });
});
