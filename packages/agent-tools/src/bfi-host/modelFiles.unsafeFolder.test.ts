import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, promises as fs, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeManifest } from "./tenantManifest.testUtil.js";
import { writeTenantManifest } from "./tenantSidecar.js";

/**
 * A tenant folder that is unsafe to follow (a link out of the store) makes only its own model
 * unavailable: a refresh of the others goes on, and nothing is ever read, written or removed
 * through the link.
 */
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-unsafe-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A directory link: a junction on Windows, which needs no privilege there. */
const linkDir = (target: string, at: string) => symlinkSync(target, at, process.platform === "win32" ? "junction" : "dir");

/** Why this machine cannot run the suite, or undefined when it can make a directory link. */
const cannotLink = ((): string | undefined => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-link-probe-"));
  try {
    mkdirSync(path.join(dir, "target"));
    linkDir(path.join(dir, "target"), path.join(dir, "link"));
    return undefined;
  } catch (e) {
    return `neither a symlink nor a junction can be created here: ${String(e)}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
})();

const FILES = [{ path: "model.gguf", bytes: 6 }, { path: "tokenizer.json", bytes: 4 }];
const CONTENTS = { "model.gguf": "WEIGHT", "tokenizer.json": "TOKS" };
const BAD = { id: "bad", format: "gguf", files: FILES };
const GOOD = { id: "good", format: "gguf", files: FILES };
const LORA = { id: "lora", format: "lora-adapter", adapterOf: "bad", files: [{ path: "adapter_model.safetensors", bytes: 4 }, { path: "adapter_config.json", bytes: 7 }] };
const LORA_CONTENTS = { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' };
const ROWS = tenantCatalogRows([BAD, GOOD, LORA]);
const refOf = (id: string) => ROWS.find((row) => row.model === `tenant-${id}`)!.ref;

const put = (folder: string, contents: Record<string, string>) => {
  mkdirSync(folder, { recursive: true });
  for (const [file, text] of Object.entries(contents)) writeFileSync(path.join(folder, file), text);
};

/** `good` and `lora` stored as downloads leave them; `bad` a complete model behind a link out of the store. */
function linkedStore() {
  const dir = tempDir();
  const elsewhere = tempDir();
  put(path.join(dir, "tenant", "good"), CONTENTS);
  put(path.join(dir, "tenant", "lora"), LORA_CONTENTS);
  put(path.join(elsewhere, "tenant", "bad"), CONTENTS);
  const manifests = [manifestFor(BAD, CONTENTS), manifestFor(GOOD, CONTENTS), manifestFor(LORA, LORA_CONTENTS)];
  storeManifest(elsewhere, manifests[0]!);
  storeManifest(dir, manifests[1]!);
  storeManifest(dir, manifests[2]!);
  const outside = path.join(elsewhere, "tenant", "bad");
  linkDir(outside, path.join(dir, "tenant", "bad"));
  const tenantFetch = vi.fn();
  const problems = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const store = createFileModelStore(dir, vi.fn(), { rows: () => ROWS, manifestOf: manifestsOf(...manifests), tenantFetch });
  const lines = () => problems.mock.calls.map((call) => String(call[0])).filter((line) => line.includes("tenant_path_invalid"));
  return { dir, store, outside, tenantFetch, lines };
}

describe.skipIf(cannotLink !== undefined)(`createFileModelStore — a tenant folder unsafe to follow${cannotLink ? ` (skipped: ${cannotLink})` : ""}`, () => {
  it("regression: one bad folder does not fail the refresh: the good model is still ready", async () => {
    const { store } = linkedStore();
    expect(await store.anyReady([refOf("bad"), refOf("good")])).toBe(true);
    expect(await store.anyReady([refOf("bad")])).toBe(false);
  });

  it("regression: the bad model reads absent, reported once per refresh however many callers and files ask", async () => {
    const { store, lines } = linkedStore();
    const refresh = () => Promise.all([refOf("bad"), refOf("good"), refOf("lora"), refOf("bad")].map((ref) => store.status(ref)));
    // The adapter's own files are fine; it reads absent because its base does.
    expect(await refresh()).toEqual(["absent", "ready", "absent", "absent"]);
    expect(lines()).toEqual([expect.stringContaining(refOf("bad"))]);
    await refresh();
    expect(lines()).toHaveLength(2);
  });

  it("regression: open, download, write and remove still refuse it, and touch nothing outside the store", async () => {
    const { dir, store, outside, tenantFetch } = linkedStore();
    const before = readdirSync(outside).sort();
    const manifest = readFileSync(path.join(outside, "manifest.json"), "utf8");
    for (const act of [store.open, store.download, store.remove]) {
      await expect(act(refOf("bad"))).rejects.toThrow("tenant_path_invalid");
    }
    await expect(writeTenantManifest(dir, { ...manifestFor(BAD, CONTENTS), license: "changed" })).rejects.toThrow("tenant_path_invalid");
    // Over a bad base too: never "download the base first", which could only be refused again.
    await expect(store.open(refOf("lora"))).rejects.toThrow("tenant_path_invalid");
    await expect(store.download(refOf("lora"))).rejects.toThrow("tenant_path_invalid");
    expect(tenantFetch).not.toHaveBeenCalled();
    expect(readdirSync(outside).sort()).toEqual(before);
    expect(readFileSync(path.join(outside, "model.gguf"), "utf8")).toBe("WEIGHT");
    expect(readFileSync(path.join(outside, "manifest.json"), "utf8")).toBe(manifest);
  });

  it("regression: a failure that is not the safety refusal still surfaces, and is not reported as one", async () => {
    const { store, lines } = linkedStore();
    vi.spyOn(fs, "lstat").mockRejectedValue(Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" }));
    await expect(store.status(refOf("good"))).rejects.toMatchObject({ code: "EACCES" });
    await expect(store.anyReady([refOf("bad"), refOf("good")])).rejects.toMatchObject({ code: "EACCES" });
    expect(lines()).toEqual([]);
  });

  it("regression: an I/O error on one model's folder is reported and does not hide a ready model", async () => {
    const { store } = linkedStore();
    const lstat = fs.lstat.bind(fs) as (target: string) => Promise<unknown>;
    vi.spyOn(fs, "lstat").mockImplementation((async (target: string) => {
      if (String(target).includes(`${path.sep}lora`)) throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
      return lstat(target);
    }) as never);
    expect(await store.anyReady([refOf("lora"), refOf("good")])).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`${refOf("lora")} unreadable: EPERM`));
    // With nothing ready the answer is unknown, never "no".
    await expect(store.anyReady([refOf("lora")])).rejects.toMatchObject({ code: "EPERM" });
  });
});
