import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, promises, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore, type TenantCatalogSnapshot } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeArtifact } from "./tenantManifest.testUtil.js";

/**
 * `status(ref, snapshot)`: a host checks a listing it has read but not published yet, through the
 * store's ONE readiness rule. The store's own `rows` / `manifestOf` stay what every other call reads.
 */
const GGUF = { id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
const LORA = {
  id: "lora1",
  format: "lora-adapter",
  adapterOf: "art1",
  files: [{ path: "adapter_model.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 7 }],
};
const LORA_FILES = { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' };
const ROWS = tenantCatalogRows([GGUF, LORA]);
const refOf = (id: string): string => ROWS.find((row) => row.source.kind === "tenant" && row.source.artifactId === id)!.ref;
const MANIFEST = manifestFor(GGUF, { "model.gguf": "WEIGHT" });

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-snapshot-"));
  storeArtifact(dir, { id: "art1", format: "gguf" }, { "model.gguf": "WEIGHT" });
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const snapshotOf = (rows = ROWS, manifestOf = manifestsOf(MANIFEST, manifestFor(LORA, LORA_FILES))): TenantCatalogSnapshot => ({ rows, manifestOf });

describe("createFileModelStore — status against a caller's listing", () => {
  it("regression: a ref only the snapshot lists is checked on disk, and stays unknown to every other call", async () => {
    const store = createFileModelStore(dir, vi.fn(), { rows: () => [], manifestOf: () => undefined });
    expect(await store.status(refOf("art1"), snapshotOf())).toBe("ready");
    await expect(store.status(refOf("art1"))).rejects.toThrow(/^unknown_model/);
    await expect(store.open(refOf("art1"))).rejects.toThrow(/^unknown_model/);
  });

  it("regression: an adapter's base is resolved in the snapshot too, and must itself be there", async () => {
    storeArtifact(dir, { id: "lora1", format: "lora-adapter", adapterOf: "art1" }, LORA_FILES);
    const store = createFileModelStore(dir, vi.fn(), { rows: () => [] });
    expect(await store.status(refOf("lora1"), snapshotOf())).toBe("ready");
    rmSync(path.join(dir, "tenant", "art1"), { recursive: true });
    expect(await store.status(refOf("lora1"), snapshotOf())).toBe("absent");
  });

  it("regression: the snapshot's manifest decides, not the store's published one", async () => {
    const replaced = manifestFor(GGUF, { "model.gguf": "CHANGE" });
    const published = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, manifestOf: manifestsOf(MANIFEST) });
    expect(await published.status(refOf("art1"), snapshotOf(ROWS, manifestsOf(replaced)))).toBe("absent");
    expect(await published.status(refOf("art1"))).toBe("ready");

    const outdated = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, manifestOf: manifestsOf(replaced) });
    expect(await outdated.status(refOf("art1"), snapshotOf())).toBe("ready");
    expect(await outdated.status(refOf("art1"))).toBe("absent");
  });

  it("a listed manifest naming another artifact is refused, for an adapter over it too; no listed manifest stands as offline", async () => {
    storeArtifact(dir, { id: "lora1", format: "lora-adapter", adapterOf: "art1" }, LORA_FILES);
    const store = createFileModelStore(dir, vi.fn(), { rows: () => [] });
    const lora = manifestFor(LORA, LORA_FILES);
    const misnamed = snapshotOf(ROWS, (id) => (id === "art1" ? { ...MANIFEST, id: "other" } : lora));
    expect(await store.status(refOf("art1"), misnamed)).toBe("absent");
    expect(await store.status(refOf("lora1"), misnamed)).toBe("absent");
    expect(await store.status(refOf("art1"), snapshotOf(ROWS, () => undefined))).toBe("ready");
  });

  it("regression: the file of a model only the snapshot lists is named, an adapter's being its base's there", async () => {
    const store = createFileModelStore(dir, vi.fn(), { rows: () => [], manifestOf: () => undefined });
    const file = path.join(dir, "tenant", "art1", "model.gguf");
    for (const id of ["art1", "lora1"]) expect(await store.fileOf!(refOf(id), snapshotOf())).toBe(file);
    await expect(store.fileOf!(refOf("art1"))).rejects.toThrow(/^unknown_model/);
    rmSync(path.join(dir, "tenant", "art1"), { recursive: true });
    expect(await store.fileOf!(refOf("art1"), snapshotOf())).toBeUndefined();
  });

  it("regression: an unchanged sidecar is read once across snapshots and published reads", async () => {
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, manifestOf: manifestsOf(MANIFEST) });
    const readFile = vi.spyOn(promises, "readFile");
    await store.status(refOf("art1"));
    await store.status(refOf("art1"), snapshotOf());
    await store.status(refOf("art1"), snapshotOf());
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});
