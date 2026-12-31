import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows, type TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import { createExpertSizeReader } from "./expertSizes.js";
import { createFileModelStore, withModelFileOverride } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeManifest } from "./tenantManifest.testUtil.js";

const sizes = { architecture: "qwen3moe", totalBytes: 40, memoryBytes: 50, tokenBytes: 4, minBudgetBytes: 8, stepBytes: 2, contextTokens: 21_000 };
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-experts-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const row = (ref: string, architecture?: string) => ({ ref, requires: { minBufferBytes: 1, ...(architecture ? { architecture } : {}) } });

/** Models as files of one folder, `<ref>.gguf` where one is there. */
function files(...refs: string[]) {
  const dir = tempDir();
  const pathOf = (ref: string) => path.join(dir, `${ref}.gguf`);
  for (const ref of refs) writeFileSync(pathOf(ref), "WEIGHT");
  return { pathOf, store: { fileOf: async (ref: string) => (refs.includes(ref) ? pathOf(ref) : undefined) } };
}

describe("createExpertSizeReader", () => {
  it("regression: asks the engine once per state of a file, and again when the file changed", async () => {
    const { pathOf, store } = files("moe");
    const read = vi.fn(async () => sizes);
    const sizesOf = createExpertSizeReader({ store, engine: () => ({ expertSizes: read }) });
    const rows = [row("moe", "qwen3moe")];
    expect(await Promise.all([sizesOf(rows), sizesOf(rows)])).toEqual([{ moe: sizes }, { moe: sizes }]);
    expect(await sizesOf(rows)).toEqual({ moe: sizes });
    expect(read).toHaveBeenCalledTimes(1);
    // For the K/V type the load uses: the step's memory and the context depend on it.
    expect(read).toHaveBeenCalledWith(pathOf("moe"), { kvDtype: "q8_0" });

    writeFileSync(pathOf("moe"), "OTHER WEIGHTS");
    await sizesOf(rows);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("regression: an answer is not carried over to another reader, so none outlives the addon that gave it", async () => {
    const { store } = files("moe");
    const { contextTokens: _none, ...older } = sizes;
    const rows = [row("moe", "qwen3moe")];
    const before = createExpertSizeReader({ store, engine: () => ({ expertSizes: async () => older as typeof sizes }) });
    expect(await before(rows)).toEqual({ moe: older });
    const after = createExpertSizeReader({ store, engine: () => ({ expertSizes: async () => sizes }) });
    expect(await after(rows)).toEqual({ moe: sizes });
  });

  it("regression: asks for every downloaded model, whatever its family is said to be, and names only those with experts", async () => {
    const { pathOf, store } = files("dense", "unnamed", "moe");
    const read = vi.fn(async (file: string) => (file === pathOf("moe") ? sizes : null));
    const sizesOf = createExpertSizeReader({ store, engine: () => ({ expertSizes: read }) });
    const rows = [row("dense", "qwen3"), row("unnamed"), row("moe", "qwen3moe"), row("absent", "qwen3moe")];
    expect(await sizesOf(rows)).toEqual({ moe: sizes });
    expect(read.mock.calls.map(([file]) => file).sort()).toEqual([pathOf("dense"), pathOf("moe"), pathOf("unnamed")]);
    // "No experts" is an answer too.
    await sizesOf(rows);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("regression: a file the engine cannot read hides no other, is reported once and asked again", async () => {
    const { pathOf, store } = files("bad", "moe");
    const report = vi.fn();
    const read = vi.fn(async (file: string) => {
      if (file === pathOf("bad")) throw new Error("load_failed: not a GGUF");
      return sizes;
    });
    const sizesOf = createExpertSizeReader({ store, engine: () => ({ expertSizes: read }), report });
    const rows = [row("bad", "qwen3moe"), row("moe", "qwen3moe")];
    expect(await sizesOf(rows)).toEqual({ moe: sizes });
    expect(await sizesOf(rows)).toEqual({ moe: sizes });
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![0]).toMatch(/of bad could not be read.*load_failed: not a GGUF/);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("regression: no engine, or an addon from before that read, answers no sizes and reports nothing", async () => {
    const { store } = files("moe");
    const report = vi.fn();
    for (const engine of [() => undefined, () => ({})]) {
      expect(await createExpertSizeReader({ store, engine, report })([row("moe", "qwen3moe")])).toEqual({});
    }
    expect(report).not.toHaveBeenCalled();
  });

  it("a store that names no files has no sizes", async () => {
    const read = vi.fn(async () => sizes);
    expect(await createExpertSizeReader({ store: {}, engine: () => ({ expertSizes: read }) })([row("moe", "qwen3moe")])).toEqual({});
    expect(read).not.toHaveBeenCalled();
  });
});

describe("the file store's fileOf", () => {
  const REF = "local/bfi/bonsai-1.7b-q1_0";
  const BASE: TenantArtifactListing = { id: "base1", format: "gguf", architecture: "qwen3moe", files: [{ path: "model.gguf", bytes: 6 }] };
  const LORA: TenantArtifactListing = {
    id: "lora1",
    format: "lora-adapter",
    baseArtifactId: "base1",
    architecture: "qwen3moe",
    files: [{ path: "adapter_model.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 7 }],
  };

  it("regression: names a tenant model's file once it is ready, and an adapter's base", async () => {
    const dir = tempDir();
    const manifest = manifestFor(BASE, { "model.gguf": "WEIGHT" });
    const rows = tenantCatalogRows([BASE, LORA]);
    const refOf = (model: string) => rows.find((r) => r.model === model)!.ref;
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, manifestOf: manifestsOf(manifest) });
    expect(await store.fileOf!(refOf("tenant-base1"))).toBeUndefined();
    expect(await store.fileOf!(refOf("tenant-lora1"))).toBeUndefined();

    const file = path.join(dir, "tenant", "base1", "model.gguf");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "WEIGHT");
    storeManifest(dir, manifest);
    expect(await store.fileOf!(refOf("tenant-base1"))).toBe(file);
    expect(await store.fileOf!(refOf("tenant-lora1"))).toBe(file);
  });

  it("regression: an adapter whose base this store does not list has no file", async () => {
    const rows = tenantCatalogRows([BASE, LORA]).filter((r) => r.model === "tenant-lora1");
    const store = createFileModelStore(tempDir(), vi.fn(), { rows: () => rows });
    expect(await store.fileOf!(rows[0]!.ref)).toBeUndefined();
  });

  it("regression: is the file a person pointed the host at", async () => {
    const dir = tempDir();
    const file = path.join(dir, "own.gguf");
    const store = withModelFileOverride(createFileModelStore(dir, vi.fn()), file);
    expect(await store.fileOf!(REF)).toBeUndefined();
    writeFileSync(file, "WEIGHT");
    expect(await store.fileOf!(REF)).toBe(file);
  });
});
