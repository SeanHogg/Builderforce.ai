import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, promises, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows, tenantRowsOfManifests, type TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import { resetSyncCalls, syncCalls } from "./fsCalls.testUtil.js";
import { createFileModelStore } from "./modelFiles.js";
import { downloadTenantArtifact } from "./tenantDownload.js";
import { manifestFor, storeModels } from "./tenantManifest.testUtil.js";
import { storedTenantRowsReader } from "./tenantSidecar.js";

/**
 * How the tenant store's work grows with the number of models (or files) at 10, 100 and 1,000: counted
 * operations, never a clock, so a scan put inside a loop fails here on any machine. Ten times the
 * models may cost ten times the work and no more; asking about ONE model must not cost more at all.
 */
vi.mock("node:fs", async (original) => (await import("./fsCalls.testUtil.js")).countedFs(await original()));

const SIZES = [10, 100, 1_000];
const TIMEOUT_MS = 180_000;

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-growth-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** The growth of each count from one size to the next: what ten times the input multiplies it by. */
const ratios = (counts: readonly number[]): number[] => counts.slice(1).map((count, i) => count / counts[i]!);
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The async path checks and file reads `work` makes. */
async function asyncCalls(work: () => Promise<unknown>): Promise<{ lstat: number; readFile: number }> {
  const lstat = vi.spyOn(promises, "lstat");
  const readFile = vi.spyOn(promises, "readFile");
  await work();
  const calls = { lstat: lstat.mock.calls.length, readFile: readFile.mock.calls.length };
  vi.restoreAllMocks();
  return calls;
}

/** What a first refresh, then one status, then opening one adapter cost in a store of `n` models, a fifth of them adapters. */
async function storeCosts(n: number) {
  const dir = tempDir();
  storeModels(dir, (n * 4) / 5, n / 5);
  resetSyncCalls();
  const rows = storedTenantRowsReader(dir);
  const store = createFileModelStore(dir, vi.fn(), { rows });
  const refresh = await asyncCalls(async () => {
    const states = await Promise.all(rows().map((row) => store.status(row.ref)));
    expect(states.filter((state) => state === "ready")).toHaveLength(n);
  });
  const scans = { ...syncCalls };
  await nextTurn();
  const status = await asyncCalls(async () => expect(await store.status("local/bfi/tenant-m0")).toBe("ready"));
  await nextTurn();
  const open = await asyncCalls(async () => {
    const opened = await store.open("local/bfi/tenant-lora0");
    await opened.stream.cancel();
    await (opened.loraAdapter!.chunks as ReadableStream<Uint8Array>).cancel();
  });
  return { refresh, scans, status, open };
}

describe("tenant store growth at 10, 100 and 1,000", () => {
  it("regression: a refresh grows with the models, and one model's status or open does not", async () => {
    const costs = [];
    for (const n of SIZES) costs.push(await storeCosts(n));
    expect(costs.map((c) => c.scans.readdir)).toEqual([1, 1, 1]);
    expect(costs.map((c) => c.scans.lstat)).toEqual(SIZES.map((n) => 2 * n + 1));
    expect(costs.map((c) => c.scans.open)).toEqual(SIZES);
    expect(ratios(costs.map((c) => c.refresh.lstat))).toEqual([10, 10]);
    expect(ratios(costs.map((c) => c.refresh.readFile))).toEqual([10, 10]);
    expect(ratios(costs.map((c) => c.status.lstat))).toEqual([1, 1]);
    expect(costs.map((c) => c.status.readFile)).toEqual([0, 0, 0]);
    expect(ratios(costs.map((c) => c.open.lstat))).toEqual([1, 1]);
    expect(ratios(costs.map((c) => c.open.readFile))).toEqual([1, 1]);
  }, TIMEOUT_MS);

  it("regression: finding a model by its ref does not scan the list for every model asked about", async () => {
    const reads: number[] = [];
    for (const n of SIZES) {
      let count = 0;
      const listed = tenantCatalogRows(Array.from({ length: n }, (_, i) => ({ id: `q${i}`, format: "gguf", files: [{ path: "model.gguf", bytes: 1 }] })));
      const rows = listed.map((row) => Object.defineProperty({ ...row }, "ref", { enumerable: true, get: () => (count++, row.ref) }));
      const store = createFileModelStore(path.join(tempDir(), "none"), vi.fn(), { rows: () => rows });
      await Promise.all(listed.map((row) => store.status(row.ref)));
      reads.push(count);
    }
    expect(reads[0]).toBeLessThanOrEqual(2 * SIZES[0]!);
    expect(ratios(reads)).toEqual([10, 10]);
  }, TIMEOUT_MS);

  it("regression: building the rows of adapters over one base reads the base once, however many there are", () => {
    const reads = SIZES.map((n) => {
      let count = 0;
      const files = [{ path: "model.gguf", bytes: 1 }];
      const base = Object.defineProperty({ id: "b", format: "gguf" }, "files", { get: () => (count++, files) }) as TenantArtifactListing;
      const adapters = Array.from({ length: n - 1 }, (_, i) => ({ id: `a${i}`, format: "lora-adapter", adapterOf: "b", files: [{ path: "adapter_model.safetensors", bytes: 1 }] }));
      expect(tenantCatalogRows([base, ...adapters])).toHaveLength(n);
      return count;
    });
    expect(ratios(reads)).toEqual([1, 1]);
  });

  it("regression: planning a download lists the folder once and checks each file once", async () => {
    const checks: number[] = [];
    for (const n of SIZES) {
      const contents = Object.fromEntries(Array.from({ length: n }, (_, i) => [i ? `part-${i}.bin` : "model.gguf", `x${i}`]));
      const manifest = manifestFor({ id: "p", format: "gguf", files: Object.keys(contents).map((file) => ({ path: file, bytes: contents[file]!.length })) }, contents);
      const dir = tempDir();
      mkdirSync(path.join(dir, "tenant", "p"), { recursive: true });
      const readdir = vi.spyOn(promises, "readdir");
      const { lstat } = await asyncCalls(async () => {
        await downloadTenantArtifact(tenantRowsOfManifests([manifest])[0]!, { dir, manifestOf: () => manifest, spanHost: "vsix" }, async () => undefined);
        expect(readdir).toHaveBeenCalledTimes(1);
      });
      checks.push(lstat);
    }
    // One check a file, over a fixed handful for the folder itself.
    expect([checks[1]! - checks[0]!, checks[2]! - checks[1]!]).toEqual([SIZES[1]! - SIZES[0]!, SIZES[2]! - SIZES[1]!]);
  }, TIMEOUT_MS);
});
