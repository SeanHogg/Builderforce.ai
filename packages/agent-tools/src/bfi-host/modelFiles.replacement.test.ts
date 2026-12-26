import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, promises, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { ArtifactManifest } from "@builderforce/model-artifact";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeArtifact } from "./tenantManifest.testUtil.js";
import { storedTenantRows } from "./tenantSidecar.js";

/**
 * Replacing an artifact that is already installed: its folder never says "complete" over a mix of
 * two versions. Until every new file is verified the old installation stands untouched; while the
 * files are swapped there is no `manifest.json`; what was verified is not fetched again.
 */
// Several real downloads a test, each flushed to the disk: a busy machine takes longer than the default allows.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const FILES = ["model.gguf", "tokenizer.json", "vocab.json"] as const;
const OLD = { "model.gguf": "OLDGGUF", "tokenizer.json": "OLDTOK", "vocab.json": "SAME" };
/** The same sizes as {@link OLD}: only a digest tells them apart. `vocab.json` did not change. */
const NEW = { "model.gguf": "NEWGGUF", "tokenizer.json": "NEWTOK", "vocab.json": "SAME" };
type Contents = Record<(typeof FILES)[number], string>;

const LISTING = { id: "art1", format: "gguf", files: FILES.map((file) => ({ path: file, bytes: OLD[file].length })) };
const ROWS = tenantCatalogRows([LISTING]);
const REF = ROWS[0]!.ref;
const OLD_MANIFEST = manifestFor(LISTING, OLD);
const NEW_MANIFEST = manifestFor(LISTING, NEW);

let dir = "";
let folder = "";
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-replace-"));
  folder = path.join(dir, "tenant", "art1");
  storeArtifact(dir, { id: "art1", format: "gguf" }, OLD);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const onDisk = (): Contents => Object.fromEntries(FILES.map((file) => [file, readFileSync(path.join(folder, file), "utf8")])) as Contents;
const marker = (): ArtifactManifest | undefined => {
  const file = path.join(folder, "manifest.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as ArtifactManifest) : undefined;
};
/** The one invariant: a completion marker stands only over exactly the files of its own version. */
const expectNoMixUnderMarker = (): void => {
  const held = marker();
  if (held) expect(onDisk()).toEqual(held.files[0]!.sha256 === NEW_MANIFEST.files[0]!.sha256 ? NEW : OLD);
};

type Answer = (file: string, signal: AbortSignal | null | undefined) => Response | Promise<Response>;
const serve: Answer = (file) => new Response(NEW[file as keyof Contents]);
function storeOf(manifest: ArtifactManifest, answer: Answer = serve) {
  const fetched: string[] = [];
  const store = createFileModelStore(dir, vi.fn(), {
    rows: () => ROWS,
    manifestOf: manifestsOf(manifest),
    tenantFetch: async (url, init) => {
      const file = url.split("/files/")[1]!;
      fetched.push(file);
      return answer(file, init.signal);
    },
  });
  return { store, fetched };
}
/** Hosts that ask about the folder: one that still lists the old version, one on the new, one with only the disk. */
const readers = () => ({ old: storeOf(OLD_MANIFEST).store, fresh: storeOf(NEW_MANIFEST).store, offline: createFileModelStore(dir, vi.fn(), { rows: () => ROWS }) });

const failSecond: Answer = (file, signal) => (file === "tokenizer.json" ? new Response("no", { status: 503 }) : serve(file, signal));

/** The next `rename` whose target is `file` in the artifact folder fails with `code`; every other one runs. */
function failRenameOver(file: string, code: string, times = 1): void {
  const rename = promises.rename.bind(promises);
  let left = times;
  vi.spyOn(promises, "rename").mockImplementation(async (from, to) => {
    if (left > 0 && String(to) === path.join(folder, file)) {
      left--;
      throw Object.assign(new Error(`${code}: rename refused`), { code });
    }
    return rename(from, to);
  });
}

describe("replacing an installed tenant artifact", () => {
  it("regression: when a later file fails, the old installation stands whole and no reader takes the mix for ready", async () => {
    const { store } = storeOf(NEW_MANIFEST, failSecond);
    await expect(store.download(REF)).rejects.toThrow("download_failed: HTTP 503");
    expect(onDisk()).toEqual(OLD);
    expect(marker()).toEqual(OLD_MANIFEST);
    const { old, fresh, offline } = readers();
    expect(await fresh.status(REF)).toBe("absent");
    await expect(fresh.open(REF)).rejects.toThrow("model_not_downloaded");
    expect([await old.status(REF), await offline.status(REF)]).toEqual(["ready", "ready"]);
    const opened = await offline.open(REF);
    expect(await new Response(opened.stream).text()).toBe(OLD["model.gguf"]);
  });

  it("regression: the next download keeps what was verified, fetches the rest and leaves only the new version", async () => {
    await expect(storeOf(NEW_MANIFEST, failSecond).store.download(REF)).rejects.toThrow("HTTP 503");
    const { store, fetched } = storeOf(NEW_MANIFEST);
    await store.download(REF);
    // Neither the staged weights nor the file that did not change is fetched.
    expect(fetched).toEqual(["tokenizer.json"]);
    expect(onDisk()).toEqual(NEW);
    expect(marker()).toEqual(NEW_MANIFEST);
    expect(await store.status(REF)).toBe("ready");
    expect((await promises.readdir(folder)).sort()).toEqual([...FILES, "manifest.json"].sort());
  });

  it("regression: a cancelled replacement leaves the old installation whole, and the next one completes", async () => {
    const cancel = new AbortController();
    const { store } = storeOf(NEW_MANIFEST, (file, signal) => {
      if (file !== "tokenizer.json") return serve(file, signal);
      // Half a file, then silence: the transfer is running when it is cancelled.
      return new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode("NEW")), cancel.abort(new Error("cancelled by the person"))) }));
    });
    await expect(store.download(REF, undefined, cancel.signal)).rejects.toThrow("cancelled by the person");
    expect(onDisk()).toEqual(OLD);
    expect(marker()).toEqual(OLD_MANIFEST);
    const next = storeOf(NEW_MANIFEST);
    await next.store.download(REF);
    expect(onDisk()).toEqual(NEW);
    expect(await next.store.status(REF)).toBe("ready");
  });

  it("regression: a failed manifest rename leaves no completion marker, and the next download fetches nothing", async () => {
    failRenameOver("manifest.json", "ENOSPC");
    await expect(storeOf(NEW_MANIFEST).store.download(REF)).rejects.toMatchObject({ code: "ENOSPC" });
    expect(marker()).toBeUndefined();
    for (const reader of Object.values(readers())) expect(await reader.status(REF)).toBe("absent");
    const { store, fetched } = storeOf(NEW_MANIFEST);
    await store.download(REF);
    expect(fetched).toEqual([]);
    expect(onDisk()).toEqual(NEW);
    expect(await store.status(REF)).toBe("ready");
  });

  it("regression: a swap refused at its first file puts the old installation back", async () => {
    failRenameOver("model.gguf", "ENOSPC");
    await expect(storeOf(NEW_MANIFEST).store.download(REF)).rejects.toMatchObject({ code: "ENOSPC" });
    expect(onDisk()).toEqual(OLD);
    expect(marker()).toEqual(OLD_MANIFEST);
    expect(await readers().offline.status(REF)).toBe("ready");
  });

  it("regression: a swap that stops half way is absent to every reader, and recovers without a fetch", async () => {
    failRenameOver("tokenizer.json", "ENOSPC");
    await expect(storeOf(NEW_MANIFEST).store.download(REF)).rejects.toMatchObject({ code: "ENOSPC" });
    expect(onDisk()).toEqual({ ...NEW, "tokenizer.json": OLD["tokenizer.json"] });
    expect(marker()).toBeUndefined();
    for (const reader of Object.values(readers())) {
      expect(await reader.status(REF)).toBe("absent");
      await expect(reader.open(REF)).rejects.toThrow("model_not_downloaded");
    }
    const { store, fetched } = storeOf(NEW_MANIFEST);
    await store.download(REF);
    expect(fetched).toEqual([]);
    expect(onDisk()).toEqual(NEW);
    expect(await store.status(REF)).toBe("ready");
  });

  it("regression: readers asking before every rename of the swap never see a marker over a mix", async () => {
    const { old, fresh, offline } = readers();
    const rename = promises.rename.bind(promises);
    const seen: string[] = [];
    vi.spyOn(promises, "rename").mockImplementation(async (from, to) => {
      expectNoMixUnderMarker();
      const now = onDisk();
      const mixed = now["model.gguf"] !== OLD["model.gguf"] || now["tokenizer.json"] !== OLD["tokenizer.json"];
      for (const reader of [old, fresh, offline]) {
        const state = await reader.status(REF);
        seen.push(state);
        if (mixed) {
          expect(state).toBe("absent");
          await expect(reader.open(REF)).rejects.toThrow("model_not_downloaded");
        }
      }
      expect(storedTenantRows(dir)).toHaveLength(marker() ? 1 : 0);
      return rename(from, to);
    });
    await storeOf(NEW_MANIFEST).store.download(REF);
    expect(new Set(seen)).toEqual(new Set(["ready", "absent"]));
    expect(await fresh.status(REF)).toBe("ready");
    expect(await old.status(REF)).toBe("absent");
  });

  it("regression: a status read that a swap overtakes is absent, never ready over files it did not check", async () => {
    const lstat = promises.lstat.bind(promises) as (target: string) => Promise<unknown>;
    const { offline } = readers();
    let swapped = false;
    let payloadChecks = 0;
    // The last payload size check of the read: a whole replacement lands just before it.
    vi.spyOn(promises, "lstat").mockImplementation((async (target: string) => {
      if (!swapped && target === path.join(folder, "vocab.json") && ++payloadChecks === 2) {
        swapped = true;
        await storeOf(NEW_MANIFEST).store.download(REF);
      }
      return lstat(target);
    }) as never);
    expect(await offline.status(REF)).toBe("absent");
    expect(swapped).toBe(true);
    expect(await offline.status(REF)).toBe("ready");
  });

  it("two callers of one replacement share it: each file is fetched once", async () => {
    const { store, fetched } = storeOf(NEW_MANIFEST);
    await Promise.all([store.download(REF), store.download(REF)]);
    expect(fetched).toEqual(["model.gguf", "tokenizer.json"]);
    expect(onDisk()).toEqual(NEW);
  });

  it("regression: a staged file damaged on disk is fetched again, never published", async () => {
    await expect(storeOf(NEW_MANIFEST, failSecond).store.download(REF)).rejects.toThrow("HTTP 503");
    const [staged] = await promises.readdir(path.join(folder, ".staged"));
    writeFileSync(path.join(folder, ".staged", staged!), "BADGGUF");
    const { store, fetched } = storeOf(NEW_MANIFEST);
    await store.download(REF);
    expect(fetched).toEqual(["model.gguf", "tokenizer.json"]);
    expect(onDisk()).toEqual(NEW);
  });

  it("regression: a third version drops the second's staged files, and nothing it did not write", async () => {
    await expect(storeOf(NEW_MANIFEST, failSecond).store.download(REF)).rejects.toThrow("HTTP 503");
    writeFileSync(path.join(folder, "notes.txt"), "MINE");
    writeFileSync(path.join(folder, ".staged", "keep.txt"), "MINE");
    const third = { ...OLD, "tokenizer.json": "3RDTOK" };
    const { store, fetched } = storeOf(manifestFor(LISTING, third), (file) => new Response(third[file as keyof Contents]));
    await store.download(REF);
    expect(fetched).toEqual(["tokenizer.json"]);
    expect(onDisk()).toEqual(third);
    expect(await promises.readdir(path.join(folder, ".staged"))).toEqual(["keep.txt"]);
    expect(readFileSync(path.join(folder, "notes.txt"), "utf8")).toBe("MINE");
  });

  it("regression: an artifact with a .staged folder of its own installs whole", async () => {
    const contents = { "model.gguf": "WEIGHT", ".staged/extra.json": "{}" };
    const listing = { id: "art2", format: "gguf", files: Object.entries(contents).map(([file, text]) => ({ path: file, bytes: text.length })) };
    const rows = tenantCatalogRows([listing]);
    const store = createFileModelStore(dir, vi.fn(), {
      rows: () => rows,
      manifestOf: manifestsOf(manifestFor(listing, contents)),
      tenantFetch: async (url) => new Response(contents[url.split("/files/")[1]! as keyof typeof contents]),
    });
    await store.download(rows[0]!.ref);
    expect(await store.status(rows[0]!.ref)).toBe("ready");
    expect(readFileSync(path.join(dir, "tenant", "art2", ".staged", "extra.json"), "utf8")).toBe("{}");
  });
});

describe("an adapter opened while it is replaced", () => {
  const BASE = { id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
  const LORA = { id: "lora1", format: "lora-adapter", adapterOf: "base1", files: [{ path: "adapter_model.safetensors", bytes: 5 }, { path: "adapter_config.json", bytes: 7 }] };
  const V1 = { "adapter_model.safetensors": "LORA1", "adapter_config.json": '{"r":1}' };
  const V2 = { "adapter_model.safetensors": "LORA2", "adapter_config.json": '{"r":2}' };

  it("regression: never pairs one version's config with another's weights", async () => {
    storeArtifact(dir, { id: "base1", format: "gguf" }, { "model.gguf": "WEIGHT" });
    storeArtifact(dir, { id: "lora1", format: "lora-adapter", adapterOf: "base1" }, V1);
    const rows = tenantCatalogRows([BASE, LORA]);
    const ref = rows.find((row) => row.model === "tenant-lora1")!.ref;
    const updater = createFileModelStore(dir, vi.fn(), {
      rows: () => rows,
      manifestOf: manifestsOf(manifestFor(BASE, { "model.gguf": "WEIGHT" }), manifestFor(LORA, V2)),
      tenantFetch: async (url) => new Response(V2[url.split("/files/")[1]! as keyof typeof V2]),
    });
    const reader = createFileModelStore(dir, vi.fn(), { rows: () => rows });
    const readFile = promises.readFile.bind(promises) as (...args: unknown[]) => Promise<unknown>;
    let replaced = false;
    // The whole replacement lands between the reader's config and its weights.
    vi.spyOn(promises, "readFile").mockImplementation((async (...args: unknown[]) => {
      const read = await readFile(...args);
      if (!replaced && String(args[0]).endsWith("adapter_config.json")) {
        replaced = true;
        await updater.download(ref);
      }
      return read;
    }) as never);
    await expect(reader.open(ref)).rejects.toThrow("model_not_downloaded");
    expect(replaced).toBe(true);
    const opened = await reader.open(ref);
    await opened.stream.cancel();
    expect(opened.loraAdapter!.config).toEqual({ r: 2 });
    expect(await new Response(opened.loraAdapter!.chunks).text()).toBe("LORA2");
  });
});
