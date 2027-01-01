import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import {
  tenantCatalogRows,
  TENANT_ADAPTER_ARCHITECTURE_MISMATCH,
  TENANT_ADAPTER_BASE_MISSING,
  type TenantArtifactListing,
} from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeManifest } from "./tenantManifest.testUtil.js";

/**
 * A tenant LoRA adapter in the host's file store (`adapterOpen.ts`): it opens as the BASE GGUF
 * plus `loraAdapter` (the adapter weights and its parsed config), reads ready only with its base,
 * and downloads its base first through the same store. Refusals are typed.
 */
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-adapter-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const BASE: TenantArtifactListing = { id: "base1", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: 6 }] };
const LORA: TenantArtifactListing = {
  id: "lora1",
  format: "lora-adapter",
  baseArtifactId: "base1",
  architecture: "qwen3",
  files: [{ path: "adapter_model.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 7 }],
};
const rowsOf = (...listings: TenantArtifactListing[]) => tenantCatalogRows(listings);
const BASE_MANIFEST = manifestFor(BASE, { "model.gguf": "WEIGHT" });
const LORA_MANIFEST = manifestFor(LORA, { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' });
/** Every file is verified against its artifact's manifest. */
const manifestOf = manifestsOf(BASE_MANIFEST, LORA_MANIFEST);
const refOf = (rows: ReturnType<typeof rowsOf>, model: string) => rows.find((r) => r.model === model)!.ref;

function put(dir: string, artifactId: string, file: string, text: string): void {
  mkdirSync(path.join(dir, "tenant", artifactId), { recursive: true });
  writeFileSync(path.join(dir, "tenant", artifactId, file), text);
}

async function text(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

describe("withTenantAdapters — open", () => {
  it("streams the base as the primary and the adapter weights with the parsed config", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    put(dir, "lora1", "adapter_config.json", '{"r":8}');
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    storeManifest(dir, LORA_MANIFEST);
    const opened = await store.open(refOf(rows, "tenant-lora1"));
    expect(opened.bytes).toBe(6);
    expect(await text(opened.stream)).toBe("WEIGHT");
    expect(opened.loraAdapter).toMatchObject({ totalBytes: 4, config: { r: 8 }, architecture: "qwen3" });
    expect(await text(opened.loraAdapter!.chunks)).toBe("LORA");
  });

  it("regression: nested adapters open the listed config beside their named weights", async () => {
    const dir = tempDir();
    const files = ["extra.safetensors", "peft/adapter_config.json", "peft/adapter_model.safetensors"];
    const listing = { ...LORA, files: files.map(path => ({ path, bytes: 4 })) };
    const contents = { "extra.safetensors": "SKIP", "peft/adapter_config.json": '{"r":8}', "peft/adapter_model.safetensors": "LORA" };
    const rows = rowsOf(BASE, listing);
    const store = createFileModelStore(dir, vi.fn(), {
      rows: () => rows,
      manifestOf: manifestsOf(BASE_MANIFEST, manifestFor(listing, contents)),
      tenantFetch: async url => new Response(Object.entries(contents).find(([file]) => url.endsWith(file))?.[1] ?? "WEIGHT"),
    });
    const ref = refOf(rows, "tenant-lora1");
    await store.download(ref);
    const opened = await store.open(ref);
    expect(await text(opened.stream)).toBe("WEIGHT");
    expect(await text(opened.loraAdapter!.chunks)).toBe("LORA");
    expect(opened.loraAdapter!.config).toEqual({ r: 8 });
  });

  it("a base that is not downloaded is a typed refusal naming the base ref", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    put(dir, "lora1", "adapter_config.json", '{"r":8}');
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    await expect(store.open(refOf(rows, "tenant-lora1"))).rejects.toThrow(`${TENANT_ADAPTER_BASE_MISSING}: ${refOf(rows, "tenant-base1")}`);
  });

  it("architectures known on both sides that differ are a typed refusal", async () => {
    const dir = tempDir();
    const rows = rowsOf({ ...BASE, architecture: "llama" }, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    put(dir, "lora1", "adapter_config.json", '{"r":8}');
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    await expect(store.open(refOf(rows, "tenant-lora1"))).rejects.toThrow(TENANT_ADAPTER_ARCHITECTURE_MISMATCH);
  });

  it("a missing or malformed adapter config is adapter_config_invalid", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    await expect(store.open(refOf(rows, "tenant-lora1"))).rejects.toThrow("adapter_config_invalid");
    put(dir, "lora1", "adapter_config.json", "[1]");
    await expect(store.open(refOf(rows, "tenant-lora1"))).rejects.toThrow("adapter_config_invalid");
  });
});

describe("withTenantAdapters — status and download", () => {
  it("is ready only when the adapter files AND the base are", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    const ref = refOf(rows, "tenant-lora1");
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    put(dir, "lora1", "adapter_config.json", '{"r":8}');
    storeManifest(dir, LORA_MANIFEST);
    expect(await store.status(ref)).toBe("absent");
    expect(await store.anyReady([ref])).toBe(false);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    expect(await store.status(ref)).toBe("ready");
    expect(await store.anyReady([ref])).toBe(true);
  });

  it("downloads an absent base first, then the adapter, with progress over the combined bytes", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    const fetched: string[] = [];
    const tenantFetch = vi.fn(async (url: string) => {
      fetched.push(url);
      const body = url.endsWith("adapter_config.json") ? '{"r":8}' : url.includes("lora1") ? "LORA" : "WEIGHT";
      return new Response(body, { headers: { "content-length": String(Buffer.byteLength(body)) } });
    });
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, tenantFetch, manifestOf });
    const progress: number[] = [];
    await store.download(refOf(rows, "tenant-lora1"), (f) => progress.push(f));
    expect(fetched[0]).toContain("base1");
    expect(fetched.slice(1).every((u) => u.includes("lora1"))).toBe(true);
    expect(progress.every((f, i) => f >= 0 && f <= 1 && (i === 0 || f >= progress[i - 1]!))).toBe(true);
    expect(progress.at(-1)).toBeCloseTo(1);
    expect(await store.status(refOf(rows, "tenant-lora1"))).toBe("ready");
  });

  it("a base already downloaded is not fetched again", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    const tenantFetch = vi.fn(async (url: string) => new Response(url.endsWith("adapter_config.json") ? '{"r":8}' : "LORA"));
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, tenantFetch, manifestOf });
    await store.download(refOf(rows, "tenant-lora1"));
    expect(tenantFetch.mock.calls.every(([url]) => String(url).includes("lora1"))).toBe(true);
  });

  it("a row that is not an adapter passes straight through", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE);
    put(dir, "base1", "model.gguf", "WEIGHT");
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    storeManifest(dir, BASE_MANIFEST);
    const opened = await store.open(refOf(rows, "tenant-base1"));
    expect(opened.loraAdapter).toBeUndefined();
    expect(await text(opened.stream)).toBe("WEIGHT");
  });
});

describe("withTenantAdapters — fileOf and adapterDirOf", () => {
  it("an adapter's fileOf is its base's file; adapterDirOf is the adapter's own folder", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    put(dir, "lora1", "adapter_model.safetensors", "LORA");
    put(dir, "lora1", "adapter_config.json", '{"r":8}');
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    storeManifest(dir, LORA_MANIFEST);
    const adapterRef = refOf(rows, "tenant-lora1");
    expect(await store.fileOf?.(adapterRef)).toBe(path.join(dir, "tenant", "base1", "model.gguf"));
    expect(await store.adapterDirOf?.(adapterRef)).toBe(path.join(dir, "tenant", "lora1"));
    // Any other row has no adapter folder; its fileOf is its own file.
    expect(await store.adapterDirOf?.(refOf(rows, "tenant-base1"))).toBeUndefined();
    expect(await store.fileOf?.(refOf(rows, "tenant-base1"))).toBe(path.join(dir, "tenant", "base1", "model.gguf"));
  });

  it("an adapter whose files are absent has no folder to name", async () => {
    const dir = tempDir();
    const rows = rowsOf(BASE, LORA);
    put(dir, "base1", "model.gguf", "WEIGHT");
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    storeManifest(dir, BASE_MANIFEST);
    expect(await store.adapterDirOf?.(refOf(rows, "tenant-lora1"))).toBeUndefined();
  });

  it("a nested PEFT bundle's folder is the weights file's own folder", async () => {
    const dir = tempDir();
    const files = ["extra.safetensors", "peft/adapter_config.json", "peft/adapter_model.safetensors"];
    const listing = { ...LORA, files: files.map((file) => ({ path: file, bytes: 4 })) };
    const contents = { "extra.safetensors": "SKIP", "peft/adapter_config.json": '{"r":8}', "peft/adapter_model.safetensors": "LORA" };
    const rows = rowsOf(BASE, listing);
    put(dir, "base1", "model.gguf", "WEIGHT");
    storeManifest(dir, BASE_MANIFEST);
    mkdirSync(path.join(dir, "tenant", "lora1", "peft"), { recursive: true });
    put(dir, "lora1", "extra.safetensors", "SKIP");
    put(dir, "lora1", "peft/adapter_config.json", '{"r":8}');
    put(dir, "lora1", "peft/adapter_model.safetensors", "LORA");
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    storeManifest(dir, manifestFor(listing, contents));
    expect(await store.adapterDirOf?.(refOf(rows, "tenant-lora1"))).toBe(path.join(dir, "tenant", "lora1", "peft"));
  });
});
