import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { configureHostEmbedder, defaultEmbedderLink, generalEmbedderLink } from "@builderforce/agent-tools/knowledge-index.js";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { formatLocalModelRef, localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { BFI_EMBEDDER_MODULE, installOnPremEmbedder, onPremEmbedder, type OnPremEmbedderDeps } from "./onPremEmbedder.js";

const link = defaultEmbedderLink();
const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-onprem-embed-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  configureHostEmbedder(undefined);
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const addonFileName = (platform = process.platform, arch = process.arch): string => `bfi_node.${platform}-${arch}.node`;
const general = generalEmbedderLink();
const module = { BfiEngine: { support: async () => ({
  embedding: general,
  embeddingModels: link.engineKey ? { [link.engineKey]: link } : {},
}) } };

/** A host with this platform's addon on disk, the model file cached or not. */
function host(options: { addon?: boolean; model?: boolean; custom?: boolean } = {}) {
  const link = options.custom ? general : defaultEmbedderLink();
  const dimensions = link.dimension ?? 4;
  const addonDir = tempDir();
  const modelDir = tempDir();
  if (options.addon !== false) writeFileSync(path.join(addonDir, addonFileName()), "");
  const row = localCatalogModel(formatLocalModelRef("bfi", link.model));
  if (options.model !== false && row?.source.kind === "hf-file") writeFileSync(path.join(modelDir, row.source.file), "x");
  const store = { status: vi.fn(async () => "ready" as const), open: vi.fn(), download: vi.fn(async () => undefined) } as unknown as FileModelStore;
  const embedder = {
    embed: vi.fn(async (texts: readonly string[]) => ({
      vectors: texts.map(() => new Float32Array(dimensions)),
      dimensions,
      pooling: link.pooling,
      normalised: link.normalised,
      revision: link.revision,
    })),
    dispose: vi.fn(),
  };
  const report = vi.fn();
  let task: (() => Promise<void>) | undefined;
  const deps: OnPremEmbedderDeps = {
    face: () => ({ addonFileName, loadBfiNode: () => module }),
    addonDirs: () => [addonDir],
    modelDir,
    store,
    importBfi: async () => ({ createBfiEmbedder: () => embedder }),
    report,
    idle: (t) => { task = t; },
  };
  return { deps, store, embedder, report, runIdle: () => task?.() };
}

const messageOf = (call: unknown[]): string => String((call[0] as Error).message);

describe("on-prem embedder: the declared chain on the agent-runtime surface", () => {
  it("regression: it is wired by DEFAULT: the first request configures the host, and the model is warm after the idle load", async () => {
    const h = host();
    installOnPremEmbedder({ ...h.deps, download: false });
    // Cold until the idle load lands: a request never waits on a model load.
    expect(await onPremEmbedder()).toBeUndefined();
    await h.runIdle();
    const port = await onPremEmbedder();
    expect(port?.dims).toBe(link.dimension ?? 4);
    expect(port?.fingerprint).toBe(`emb1|${link.vendor}|${link.model}|${link.revision}|${link.dimension ?? 4}|${link.pooling}|l2`);
    expect(h.report).not.toHaveBeenCalled();
  });

  it("regression: no addon for this platform degrades to exact + lexical and REPORTS it", async () => {
    const h = host({ addon: false });
    installOnPremEmbedder({ ...h.deps, download: false });
    expect(await onPremEmbedder()).toBeUndefined();
    expect(h.report).toHaveBeenCalledTimes(1);
    expect(messageOf(h.report.mock.calls[0]!)).toMatch(/^embedder_no_native_bfi:/);
    expect(h.store.download).not.toHaveBeenCalled();
  });

  it("regression: no @seanhogg/bfi-node install at all degrades and REPORTS it", async () => {
    const h = host();
    installOnPremEmbedder({ ...h.deps, face: () => undefined, download: false });
    expect(await onPremEmbedder()).toBeUndefined();
    expect(messageOf(h.report.mock.calls[0]!)).toMatch(/^embedder_no_native_bfi:/);
  });

  it("regression: an addon that will not load is reported with its own reason, then reads as no engine", async () => {
    const h = host();
    const failure = new Error("missing libvulkan");
    installOnPremEmbedder({ ...h.deps, face: () => ({ addonFileName, loadBfiNode: () => { throw failure; } }), download: false });
    expect(await onPremEmbedder()).toBeUndefined();
    expect(h.report).toHaveBeenCalledWith(failure);
    expect(h.report.mock.calls.some((c) => /^embedder_no_native_bfi:/.test(messageOf(c)))).toBe(true);
  });

  it("regression: with the addon but no cached model the model is downloaded ONCE, and the degrade is reported", async () => {
    const h = host({ model: false });
    installOnPremEmbedder(h.deps);
    expect(await onPremEmbedder()).toBeUndefined();
    expect(await onPremEmbedder()).toBeUndefined();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.store.download).toHaveBeenCalledTimes(1);
    expect(h.store.download).toHaveBeenCalledWith(formatLocalModelRef("bfi", defaultEmbedderLink().model));
    expect(h.report.mock.calls.some((c) => /^embedder_model_not_cached:/.test(messageOf(c)))).toBe(true);
  });

  it("opting out of the download leaves it to the user, still reported", async () => {
    const h = host({ model: false });
    installOnPremEmbedder({ ...h.deps, download: false });
    expect(await onPremEmbedder()).toBeUndefined();
    expect(h.store.download).not.toHaveBeenCalled();
    expect(h.report).toHaveBeenCalledTimes(1);
  });

  it("regression: a failed model download is reported, not swallowed", async () => {
    const h = host({ model: false });
    (h.store.download as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("HTTP 503"));
    installOnPremEmbedder(h.deps);
    await onPremEmbedder();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(h.report.mock.calls.some((c) => /^embedder_model_download_failed: HTTP 503/.test(messageOf(c)))).toBe(true);
  });

  it("a failed brain-embedded import fails the model load, which is reported", async () => {
    const h = host();
    installOnPremEmbedder({ ...h.deps, importBfi: async () => { throw new Error("Cannot find package"); }, download: false });
    await onPremEmbedder();
    await h.runIdle();
    expect(await onPremEmbedder()).toBeUndefined();
    expect(h.report.mock.calls.some((c) => String((c[0] as Error).message).includes("Cannot find package"))).toBe(true);
  });
});

describe("regression: the Bfi embedder specifier", () => {
  it("regression: the Bfi embedder specifier names a real export of brain-embedded (tsc no longer checks it)", () => {
    const scope = BFI_EMBEDDER_MODULE.split("/");
    const packageName = scope.slice(0, 2).join("/");
    const subpath = `./${scope.slice(2).join("/")}`;
    const manifest = JSON.parse(readFileSync(new URL("../../../../../packages/brain-embedded/package.json", import.meta.url), "utf8")) as {
      name: string;
      exports: Record<string, unknown>;
    };
    expect(manifest.name).toBe(packageName);
    expect(Object.keys(manifest.exports)).toContain(subpath);
  });
});

it("regression: custom GGUF knowledge vectors never use a catalog name or expose a local path", async () => {
  const h = host({ model: false, custom: true });
  const fingerprints = new Set<string>();
  for (const name of ["first.gguf", "second.gguf"]) {
    const modelFile = path.join(h.deps.modelDir!, name);
    writeFileSync(modelFile, name);
    installOnPremEmbedder({ ...h.deps, modelFile });
    expect(await onPremEmbedder(modelFile)).toBeUndefined();
    await h.runIdle();
    const port = await onPremEmbedder(modelFile);
    expect(port?.fingerprint).toMatch(/^emb1\|local\|gguf-[0-9a-f]{64}\|/);
    expect(port?.fingerprint).not.toContain(name);
    fingerprints.add(port!.fingerprint);
  }
  expect(fingerprints.size).toBe(2);
  expect(h.store.download).not.toHaveBeenCalled();
});

it("regression: a replaced GGUF cannot label resident vectors with a new file identity", async () => {
  const h = host({ model: false, custom: true });
  const modelFile = path.join(h.deps.modelDir!, "replace.gguf");
  writeFileSync(modelFile, "one");
  installOnPremEmbedder({ ...h.deps, modelFile });
  await onPremEmbedder(modelFile);
  await h.runIdle();
  const original = await onPremEmbedder(modelFile);
  expect((await original!.embed(["before"]))[0]).toEqual(new Float32Array(4));
  writeFileSync(modelFile, "two replacement");
  await expect(original!.embed(["after"])).rejects.toThrow(/changed/);
  await onPremEmbedder(modelFile);
  await h.runIdle();
  expect(await onPremEmbedder(modelFile)).toBeUndefined();
});

it("regression: a supplied model never replaces the catalog host or its resident port", async () => {
  const catalog = host();
  installOnPremEmbedder(catalog.deps);
  await onPremEmbedder();
  await catalog.runIdle();
  const original = await onPremEmbedder();
  expect(original).toBeDefined();
  const h = host({ model: false, custom: true });
  const modelFile = path.join(h.deps.modelDir!, "custom");
  writeFileSync(modelFile, "mine");
  installOnPremEmbedder({ ...h.deps, modelFile });
  expect(await onPremEmbedder(modelFile)).toBeUndefined();
  expect(await onPremEmbedder()).toBe(original);
  await h.runIdle();
  expect((await onPremEmbedder(modelFile))?.fingerprint).toMatch(/^emb1[|]local[|]gguf-/);
  expect(await onPremEmbedder()).toBe(original);
  expect(catalog.embedder.dispose).not.toHaveBeenCalled();
});

it("regression: a missing supplied file reports keyword search without a catalog download", async () => {
  const h = host({ model: false, custom: true });
  const modelFile = path.join(h.deps.modelDir!, "missing");
  installOnPremEmbedder({ ...h.deps, modelFile });
  expect(await onPremEmbedder(modelFile)).toBeUndefined();
  expect(await onPremEmbedder(modelFile)).toBeUndefined();
  expect(h.report).toHaveBeenCalledTimes(1);
  expect(h.store.download).not.toHaveBeenCalled();
});

it.runIf(Boolean(link.engineKey))("a model-specific default needs native support before downloading", async () => {
  const h = host({ model: false });
  installOnPremEmbedder({ ...h.deps, face: () => ({ addonFileName, loadBfiNode: () => ({ BfiEngine: class {} }) }) });
  expect(await onPremEmbedder()).toBeUndefined();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(h.store.download).not.toHaveBeenCalled();
  expect(h.report.mock.calls.some((call) => /does not declare/.test(messageOf(call)))).toBe(true);
});
