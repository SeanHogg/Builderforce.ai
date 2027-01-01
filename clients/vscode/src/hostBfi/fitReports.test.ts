import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { EngineFitReport, LocalCatalogModel, LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { createFitReportReader, withFitReports } from "./fitReports";

/** The reader of the engine's header-derived fit plans: what each row is asked with, what is
 *  memoized, and what an engine without `fit` leaves to the estimate. */
const FILE = fileURLToPath(import.meta.url);
const BASE_FILE = fileURLToPath(new URL("./runtime.ts", import.meta.url));
const ADAPTER_DIR = path.dirname(FILE);

const plan = (over: Partial<EngineFitReport> = {}): EngineFitReport => ({
  device: "cpu",
  architecture: "qwen3",
  fits: true,
  needBytes: 100,
  budgetBytes: 200,
  contextTokens: 4096,
  breakdown: { weightsBytes: 60, kvCacheBytes: 20, recurrentStateBytes: 0, workingSetBytes: 20, stepBytes: 0 },
  ...over,
});

const row = (ref: string, over: Partial<LocalCatalogModel> = {}): LocalCatalogModel => ({
  ref,
  format: "gguf",
  runtime: "bfi",
  model: ref,
  label: ref,
  family: "qwen3",
  params: 0,
  bytes: 100,
  contextTokens: 32_768,
  tools: true,
  uses: ["chat"],
  recommended: false,
  requires: { architecture: "qwen3", minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 1 } },
  source: { kind: "tenant", artifactId: ref, files: ["model.gguf"] },
  ...over,
});

const ADAPTER = row("local/bfi/tenant-a1", {
  source: {
    kind: "tenant",
    artifactId: "a1",
    files: ["adapter_model.safetensors", "adapter_config.json"],
    adapterOf: "base",
    baseRef: "local/bfi/tenant-d",
    architecture: "qwen3",
  },
});

function readerOf(
  files: Readonly<Record<string, string | undefined>>,
  engine: { fit?: (file: string, options?: never) => Promise<EngineFitReport> },
  dirs: Readonly<Record<string, string | undefined>> = {},
  report = vi.fn(),
) {
  const store = { fileOf: async (ref: string) => files[ref], adapterDirOf: async (ref: string) => dirs[ref] };
  const reader = createFitReportReader({ store, engine: () => engine, report });
  return { reader, report };
}

describe("createFitReportReader", () => {
  it("a dense row is read from its file with the load's defaults, a MoE row with the load's K/V type", async () => {
    const engine = { fit: vi.fn(async () => plan()) };
    const { reader } = readerOf({ "local/bfi/tenant-d": FILE, "local/bfi/tenant-m": FILE }, engine);
    const moe = row("local/bfi/tenant-m", { requires: { architecture: "qwen3moe", minBufferBytes: 1, cpu: { minDeviceMemoryBytes: 1 } } });
    const reports = await reader([row("local/bfi/tenant-d"), moe], undefined, undefined, "24GiB");
    expect(Object.keys(reports)).toEqual(["local/bfi/tenant-d", "local/bfi/tenant-m"]);
    expect(engine.fit).toHaveBeenCalledTimes(2);
    expect(engine.fit).toHaveBeenCalledWith(FILE, { expertMemory: "24GiB" });
    expect(engine.fit).toHaveBeenCalledWith(FILE, { kvDtype: "q8_0", expertMemory: "24GiB" });
  });

  it("an adapter row is the plan of its base's file with the adapter's own folder; without either there is none", async () => {
    const engine = { fit: vi.fn(async () => plan()) };
    // As the real store answers: `fileOf` of an adapter row IS its base's file
    // (`withTenantAdapters`), and the adapter's folder comes from `adapterDirOf`.
    const files = { "local/bfi/tenant-a1": BASE_FILE, "local/bfi/tenant-d": BASE_FILE };
    const { reader } = readerOf(files, engine, { "local/bfi/tenant-a1": ADAPTER_DIR });
    await reader([ADAPTER]);
    expect(engine.fit).toHaveBeenCalledExactlyOnceWith(BASE_FILE, { loraAdapter: { dir: ADAPTER_DIR, architecture: "qwen3" } });
    // The base row and the adapter over it are two asks of the SAME file, read in one listing:
    // two reads, not three — the adapter's ask is its own cache entry, not an overwrite of the
    // base's (regression: one entry per file asked the base's file twice more).
    await reader([row("local/bfi/tenant-d"), ADAPTER]);
    expect(engine.fit).toHaveBeenCalledTimes(2);
    // And either ask of the next listing is the one already read.
    await reader([ADAPTER]);
    await reader([row("local/bfi/tenant-d")]);
    expect(engine.fit).toHaveBeenCalledTimes(2);
    // No file for the row (its base is not downloaded) or no adapter folder: no exact plan.
    expect(await readerOf({}, engine, { "local/bfi/tenant-a1": ADAPTER_DIR }).reader([ADAPTER])).toEqual({});
    expect(await readerOf({ "local/bfi/tenant-a1": BASE_FILE }, engine).reader([ADAPTER])).toEqual({});
  });

  it("a report is read once per state of the file", async () => {
    const engine = { fit: vi.fn(async () => plan()) };
    const { reader } = readerOf({ "local/bfi/tenant-d": FILE }, engine);
    await reader([row("local/bfi/tenant-d")]);
    await reader([row("local/bfi/tenant-d")]);
    expect(engine.fit).toHaveBeenCalledTimes(1);
  });

  it("an engine without `fit` answers no reports, and the record is unchanged", async () => {
    const { reader } = readerOf({ "local/bfi/tenant-d": FILE }, {});
    expect(await reader([row("local/bfi/tenant-d")])).toEqual({});
    const support = { supported: false, f16: false, maxBufferBytes: 0, backends: { cpu: { supported: true, simd: true, threads: 8 } } } as LocalDeviceSupport;
    expect(withFitReports(support, {})).toBe(support);
  });

  it("a model the engine cannot read is reported once and left out, and asked again next listing", async () => {
    const engine = { fit: vi.fn(async () => Promise.reject(new Error("load_failed: bad header"))) };
    const { reader, report } = readerOf({ "local/bfi/tenant-d": FILE }, engine);
    expect(await reader([row("local/bfi/tenant-d")])).toEqual({});
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("local/bfi/tenant-d"));
    expect(await reader([row("local/bfi/tenant-d")])).toEqual({});
    expect(engine.fit).toHaveBeenCalledTimes(2);
  });
});

describe("withFitReports", () => {
  it("the reports ride the CPU backend's record", () => {
    const reports = { "local/bfi/tenant-d": plan() };
    const cpu = { supported: true, simd: true, threads: 8 };
    const support = { supported: false, f16: false, maxBufferBytes: 0, backends: { cpu } } as LocalDeviceSupport;
    expect(withFitReports(support, reports).backends?.cpu?.fitReports).toEqual(reports);
    expect(withFitReports(support, reports).backends?.cpu).toMatchObject(cpu);
  });
});
