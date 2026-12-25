import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { storedTenantRows, TENANT_MANIFEST_SIDECAR } from "./tenantSidecar.js";
import { manifestFor, manifestsOf, storeManifest } from "./tenantManifest.testUtil.js";

/**
 * A downloaded tenant model's sidecar (`tenant/<id>/manifest.json`, the §2 manifest bfi reads):
 * a process that never saw the artifact listing (the editor's bfi worker, `bfi ls`) learns the
 * store's tenant models from it. It is written last, only once every file matched its digest,
 * and a manifest can claim only its own folder. An adapter's files are stored, and it opens
 * over its base.
 */
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-sidecar-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const BASE_LISTING = { id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
const ROWS = tenantCatalogRows([
  BASE_LISTING,
  { id: "lora1", format: "lora-adapter", baseArtifactId: "base1", files: [{ path: "adapter.safetensors", bytes: 4 }] },
]);
const BASE = ROWS.find((r) => r.model === "tenant-base1")!;
const ADAPTER = ROWS.find((r) => r.model === "tenant-lora1")!;
const BASE_MANIFEST = manifestFor(BASE_LISTING, { "model.gguf": "WEIGHT" });

const body = (text: string) => new Response(text, { headers: { "content-length": String(Buffer.byteLength(text)) } });

describe("tenant manifest sidecar", () => {
  it("regression: a completed download writes the manifest, and storedTenantRows derives the row back", async () => {
    const dir = tempDir();
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch: async () => body("WEIGHT"), manifestOf: manifestsOf(BASE_MANIFEST) });
    await store.download(BASE.ref);
    expect(JSON.parse(readFileSync(path.join(dir, "tenant", "base1", TENANT_MANIFEST_SIDECAR), "utf8")).id).toBe("base1");
    expect(storedTenantRows(dir).map((r) => r.ref)).toEqual([BASE.ref]);
  });

  it("regression: a ready-looking folder with no manifest is absent; its download keeps the verified file and writes the manifest", async () => {
    const dir = tempDir();
    mkdirSync(path.join(dir, "tenant", "base1"), { recursive: true });
    writeFileSync(path.join(dir, "tenant", "base1", "model.gguf"), "WEIGHT");
    const tenantFetch = vi.fn(async () => body("WEIGHT"));
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch, manifestOf: manifestsOf(BASE_MANIFEST) });
    expect(await store.status(BASE.ref)).toBe("absent");
    await store.download(BASE.ref);
    expect(tenantFetch).not.toHaveBeenCalled();
    expect(await store.status(BASE.ref)).toBe("ready");
    expect(storedTenantRows(dir).map((r) => r.ref)).toEqual([BASE.ref]);
  });

  it("an empty store has no tenant rows, silently", () => {
    const report = vi.fn();
    expect(storedTenantRows(tempDir(), report)).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  });

  it("regression: a manifest claiming another folder, or reading outside its own, is ignored and reported", () => {
    const dir = tempDir();
    const folder = path.join(dir, "tenant", "evil");
    mkdirSync(folder, { recursive: true });
    writeFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR), JSON.stringify(BASE_MANIFEST));
    storeManifest(dir, { ...BASE_MANIFEST, files: [{ ...BASE_MANIFEST.files[0]!, path: "../evil/model.gguf" }] });
    const report = vi.fn();
    expect(storedTenantRows(dir, report)).toEqual([]);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it("a malformed manifest is reported and ignored", () => {
    const dir = tempDir();
    mkdirSync(path.join(dir, "tenant", "base1"), { recursive: true });
    writeFileSync(path.join(dir, "tenant", "base1", TENANT_MANIFEST_SIDECAR), "{not json");
    const report = vi.fn();
    expect(storedTenantRows(dir, report)).toEqual([]);
    expect(report).toHaveBeenCalledWith(expect.stringContaining("unreadable"));
  });

  it("a folder without a manifest (a download in progress) contributes nothing", () => {
    const dir = tempDir();
    mkdirSync(path.join(dir, "tenant", "base1"), { recursive: true });
    const report = vi.fn();
    expect(storedTenantRows(dir, report)).toEqual([]);
    expect(report).not.toHaveBeenCalled();
  });
});

describe("tenant download digest", () => {
  it("regression: a file that does not match its digest is deleted, no manifest is written, and the span is failed", async () => {
    const dir = tempDir();
    const spans: OwnModelSpan[] = [];
    const store = createFileModelStore(dir, vi.fn(), {
      rows: () => ROWS,
      tenantFetch: async () => body("WEIRDO"),
      manifestOf: manifestsOf(BASE_MANIFEST),
      postSpan: (span) => spans.push(span),
      spanHost: "vsix",
    });
    await expect(store.download(BASE.ref)).rejects.toMatchObject({ code: "artifact_digest_mismatch" });
    expect(existsSync(path.join(dir, "tenant", "base1", "model.gguf"))).toBe(false);
    expect(existsSync(path.join(dir, "tenant", "base1", TENANT_MANIFEST_SIDECAR))).toBe(false);
    expect(await store.status(BASE.ref)).toBe("absent");
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ kind: "own_model.download", attributes: { host: "vsix", files: 1, bytes: 6, digestAlg: "sha256", outcome: "failed" } });
    expect(spans[0]!.error).toMatch(/^artifact_digest_mismatch/);
  });

  it("regression: a verified download posts a verified span", async () => {
    const spans: OwnModelSpan[] = [];
    const store = createFileModelStore(tempDir(), vi.fn(), {
      rows: () => ROWS,
      tenantFetch: async () => body("WEIGHT"),
      manifestOf: manifestsOf(BASE_MANIFEST),
      postSpan: (span) => spans.push(span),
    });
    await store.download(BASE.ref);
    expect(spans.map((s) => s.attributes.outcome)).toEqual(["verified"]);
  });

  it("regression: with no algorithm in the manifest or the response, the entry digest is sha256 (the §2 contract) and is verified", async () => {
    const dir = tempDir();
    const spans: OwnModelSpan[] = [];
    const { digestAlg: _omitted, ...legacy } = BASE_MANIFEST.files[0]!;
    const store = createFileModelStore(dir, vi.fn(), {
      rows: () => ROWS,
      tenantFetch: async () => body("WEIGHT"),
      manifestOf: manifestsOf({ ...BASE_MANIFEST, files: [legacy] }),
      postSpan: (span) => spans.push(span),
    });
    await store.download(BASE.ref);
    expect(await store.status(BASE.ref)).toBe("ready");
    expect(spans[0]!.attributes).toMatchObject({ digestAlg: "sha256", outcome: "verified" });
  });

  it("regression: an entry with no algorithm of its own is not re-labelled by the x-artifact-digest-alg header", async () => {
    const dir = tempDir();
    const { digestAlg: _omitted, ...legacy } = BASE_MANIFEST.files[0]!;
    const tenantFetch = async () => new Response("WEIGHT", { headers: { "content-length": "6", "x-artifact-digest-alg": "sha256-parts-32MiB" } });
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch, manifestOf: manifestsOf({ ...BASE_MANIFEST, files: [legacy] }) });
    await store.download(BASE.ref);
    expect(await store.status(BASE.ref)).toBe("ready");
  });

  it("regression: a legacy entry (no digestAlg) already on disk is verified in place, not trusted or re-fetched", async () => {
    const dir = tempDir();
    const { digestAlg: _omitted, ...legacy } = BASE_MANIFEST.files[0]!;
    mkdirSync(path.join(dir, "tenant", "base1"), { recursive: true });
    writeFileSync(path.join(dir, "tenant", "base1", "model.gguf"), "WEIGHT");
    const tenantFetch = vi.fn(async () => body("WEIGHT"));
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch, manifestOf: manifestsOf({ ...BASE_MANIFEST, files: [legacy] }) });
    await store.download(BASE.ref);
    expect(tenantFetch).not.toHaveBeenCalled();
    expect(await store.status(BASE.ref)).toBe("ready");
  });

  it("regression: a same-size, wrong-content file with no manifest never wins over the verified download", async () => {
    const dir = tempDir();
    const file = path.join(dir, "tenant", "base1", "model.gguf");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, "WRONG!");
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch: async () => body("WEIGHT"), manifestOf: manifestsOf(BASE_MANIFEST) });
    await store.download(BASE.ref);
    expect(readFileSync(file, "utf8")).toBe("WEIGHT");
    expect(await store.status(BASE.ref)).toBe("ready");
  });

  it("regression: a matching size cannot hide a different artifact digest or owner", async () => {
    const dir = tempDir();
    const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, tenantFetch: async () => body("WEIGHT"), manifestOf: manifestsOf(BASE_MANIFEST) });
    await store.download(BASE.ref);
    for (const stale of [manifestFor(BASE_LISTING, { "model.gguf": "OTHER!" }), { ...BASE_MANIFEST, tenantId: 2 }]) {
      storeManifest(dir, stale);
      expect(await store.status(BASE.ref)).toBe("absent");
      await expect(store.open(BASE.ref)).rejects.toThrow("model_not_downloaded");
    }
  });

  it("a tenant download with no manifest to verify against is refused", async () => {
    const store = createFileModelStore(tempDir(), vi.fn(), { rows: () => ROWS, tenantFetch: async () => body("WEIGHT") });
    await expect(store.download(BASE.ref)).rejects.toThrow(/^tenant_manifest_unavailable/);
  });
});

describe("tenant LoRA adapter", () => {
  it("regression: the adapter download brings its base too, and open loads the adapter over the base", async () => {
    const dir = tempDir();
    const loraListing = {
      id: "lora1",
      format: "lora-adapter",
      baseArtifactId: "base1",
      files: [{ path: "adapter.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 8 }],
    };
    const rows = tenantCatalogRows([BASE_LISTING, loraListing]);
    const adapter = rows.find((r) => r.model === "tenant-lora1")!;
    const tenantFetch = async (url: string) => (url.endsWith("adapter_config.json") ? body('{"r":8}') : body(url.includes("lora1") ? "LORA" : "WEIGHT"));
    const manifestOf = manifestsOf(BASE_MANIFEST, manifestFor(loraListing, { "adapter.safetensors": "LORA", "adapter_config.json": '{"r":8}' }));
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, tenantFetch, manifestOf });
    await store.download(adapter.ref);
    expect(await store.status(adapter.ref)).toBe("ready");
    expect(ADAPTER.ref).toBe(adapter.ref);
    const opened = await store.open(adapter.ref);
    expect(opened.bytes).toBe(6);
    expect(opened.loraAdapter).toMatchObject({ totalBytes: 4, config: { r: 8 } });
    await opened.stream.cancel();
    await opened.loraAdapter!.chunks.cancel();
    // Both manifests are on disk: a process that never saw the listing derives both rows.
    expect(storedTenantRows(dir).map((r) => r.ref).sort()).toEqual([BASE.ref, adapter.ref].sort());
  });
});
