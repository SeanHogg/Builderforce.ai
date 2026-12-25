import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows, type TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore, type FileModelStoreOptions } from "./modelFiles.js";
import { manifestFor, manifestsOf } from "./tenantManifest.testUtil.js";

/**
 * Tenant downloads at their edges: a folder that becomes a link while a file is being fetched, a
 * manifest that is a link, an empty file, and two names that are one file on some platform.
 * A link is a junction on Windows, which needs no privilege there.
 */
const linkDir = (target: string, at: string) => symlinkSync(target, at, process.platform === "win32" ? "junction" : "dir");

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-edges-"));
  dirs.push(dir);
  return dir;
};
let problems: string[] = [];
beforeEach(() => {
  problems = [];
  vi.spyOn(console, "error").mockImplementation((line: unknown) => void problems.push(String(line)));
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A store that serves one GGUF artifact holding `contents`; `onFetch` runs before each file's answer. */
function storeOf(contents: Record<string, string>, onFetch: (file: string) => void = () => undefined) {
  const listing: TenantArtifactListing = { id: "art1", format: "gguf", files: Object.entries(contents).map(([file, text]) => ({ path: file, bytes: text.length })) };
  const rows = tenantCatalogRows([listing]);
  const dir = tempDir();
  const fetched: string[] = [];
  const tenantFetch: NonNullable<FileModelStoreOptions["tenantFetch"]> = async (url) => {
    const file = decodeURIComponent(url.split("/files/")[1]!);
    fetched.push(file);
    onFetch(file);
    return new Response(contents[file]!, { headers: { "content-length": String(contents[file]!.length) } });
  };
  const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, manifestOf: manifestsOf(manifestFor(listing, contents)), tenantFetch });
  return { store, ref: rows[0]!.ref, folder: path.join(dir, "tenant", "art1"), fetched };
}

describe("a folder that becomes a link during a download", () => {
  it("regression: is refused before the next file's folder is made", async () => {
    const outside = tempDir();
    const at: { folder?: string } = {};
    const s = storeOf({ "model.gguf": "WEIGHT", "extra/deep/notes.json": "{}" }, () => linkDir(outside, path.join(at.folder!, "extra")));
    at.folder = s.folder;
    await expect(s.store.download(s.ref)).rejects.toThrow("tenant_path_invalid");
    expect(s.fetched).toEqual(["model.gguf"]);
    expect(readdirSync(outside)).toEqual([]);
    expect(await s.store.status(s.ref)).toBe("absent");
  });

  it("regression: is refused before the fetched file is renamed into place", async () => {
    const outside = tempDir();
    const at: { folder?: string } = {};
    const s = storeOf({ "weights/model.gguf": "WEIGHT" }, () => {
      rmSync(path.join(at.folder!, "weights"), { recursive: true });
      linkDir(outside, path.join(at.folder!, "weights"));
    });
    at.folder = s.folder;
    await expect(s.store.download(s.ref)).rejects.toThrow("tenant_path_invalid");
    expect(readdirSync(outside)).toEqual([]);
  });
});

describe("a manifest that is a link", () => {
  async function linkedManifest() {
    const s = storeOf({ "model.gguf": "WEIGHT" });
    await s.store.download(s.ref);
    const outside = tempDir();
    writeFileSync(path.join(outside, "keep.txt"), "KEEP");
    rmSync(path.join(s.folder, "manifest.json"));
    linkDir(outside, path.join(s.folder, "manifest.json"));
    const intact = () => expect([readdirSync(outside), readFileSync(path.join(outside, "keep.txt"), "utf8")]).toEqual([["keep.txt"], "KEEP"]);
    return { ...s, intact };
  }

  it("regression: is never read: the model is unavailable, reported, and does not open", async () => {
    const { store, ref } = await linkedManifest();
    expect(await store.status(ref)).toBe("absent");
    expect(problems.filter((line) => line.includes("the manifest is a symlink"))).toHaveLength(1);
    await expect(store.open(ref)).rejects.toThrow("tenant_path_invalid");
  });

  it("regression: does not stop a removal, which leaves what it leads to alone", async () => {
    const { store, ref, folder, intact } = await linkedManifest();
    await store.remove(ref);
    expect(lstatSync(folder, { throwIfNoEntry: false })).toBeUndefined();
    intact();
  });

  it("regression: is replaced by a new download, not written through", async () => {
    const { store, ref, folder, intact } = await linkedManifest();
    await store.download(ref);
    expect(lstatSync(path.join(folder, "manifest.json")).isFile()).toBe(true);
    expect(await store.status(ref)).toBe("ready");
    intact();
  });
});

describe("what a manifest lists", () => {
  it("regression: an empty file listed as empty is complete, and its model opens", async () => {
    const { store, ref, folder } = storeOf({ "model.gguf": "WEIGHT", "added_tokens.txt": "" });
    await store.download(ref);
    expect(lstatSync(path.join(folder, "added_tokens.txt")).size).toBe(0);
    expect(await store.status(ref)).toBe("ready");
    const opened = await store.open(ref);
    expect(opened.bytes).toBe(6);
    await opened.stream.cancel();
    writeFileSync(path.join(folder, "added_tokens.txt"), "x");
    expect(await store.status(ref)).toBe("absent");
  });

  it("regression: two names that are one file on some platform are refused before anything is fetched", async () => {
    const { store, ref, folder, fetched } = storeOf({ "model.gguf": "WEIGHT", "MODEL.gguf": "OTHERS" });
    await expect(store.download(ref)).rejects.toThrow('duplicate file: "model.gguf" and "MODEL.gguf" are one file on some platforms');
    expect(fetched).toEqual([]);
    expect(lstatSync(folder, { throwIfNoEntry: false })).toBeUndefined();
  });
});

describe("an adapter's weights", () => {
  interface WeightsCase {
    note: string;
    files: string[];
    serves: { weights: string; config: string } | null;
  }
  const golden = JSON.parse(readFileSync(new URL("../../../model-artifact/test-fixtures/manifest-golden.json", import.meta.url), "utf8")) as { adapterWeights: WeightsCase[] };

  // The same cases run in bfi (`crates/bfi-runtime/tests/manifest_golden.rs`): one adapter opens the same files on both.
  it.each(golden.adapterWeights.map((c) => [c.note, c] as const))("regression: %s", async (_note, c) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const base = { id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
    const contents = Object.fromEntries(c.files.map((file) => [file, file.endsWith(".json") ? JSON.stringify({ from: file }) : `weights of ${file}`]));
    const lora = { id: "lora1", format: "lora-adapter", adapterOf: "base1", files: c.files.map((file) => ({ path: file, bytes: contents[file]!.length })) };
    const rows = tenantCatalogRows([base, lora]);
    const row = rows.find((r) => r.model === "tenant-lora1");
    const dir = tempDir();
    const manifests = [manifestFor(base, { "model.gguf": "WEIGHT" }), manifestFor(lora, contents)];
    const store = createFileModelStore(dir, vi.fn(), {
      rows: () => rows,
      manifestOf: manifestsOf(...manifests),
      tenantFetch: async (url) => new Response(url.includes("/base1/") ? "WEIGHT" : contents[decodeURIComponent(url.split("/files/")[1]!)]!),
    });
    if (!c.serves && !row) return;
    await store.download(row!.ref);
    if (!c.serves) {
      await expect(store.open(row!.ref)).rejects.toThrow("adapter_config_invalid");
      return;
    }
    const opened = await store.open(row!.ref);
    await opened.stream.cancel();
    expect(opened.loraAdapter!.config).toEqual({ from: c.serves.config });
    expect(await new Response(opened.loraAdapter!.chunks).text()).toBe(`weights of ${c.serves.weights}`);
  });
});
