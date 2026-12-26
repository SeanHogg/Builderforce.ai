import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { ArtifactManifest } from "@builderforce/model-artifact";
import { tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeArtifact } from "./tenantManifest.testUtil.js";
import { tenantFilesReady } from "./tenantReady.js";

/**
 * A connected host compares the installed manifest with the listing's by what LOADS (`artifactLoadIdentity`):
 * the same adapter files over another base are another model; a new eval or licence is not.
 */
const LISTING = { id: "lora1", format: "lora-adapter", baseArtifactId: "base1" };
const CONTENTS = { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' };
const FILES = Object.keys(CONTENTS);
const STORED = manifestFor({ ...LISTING, files: FILES.map((file) => ({ path: file, bytes: 0 })) }, CONTENTS);
const BASE = { artifactId: "base1", revision: "r1", fingerprint: "sha256:f" };

let dir = "";
let problems: string[] = [];
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "bf-identity-"));
  storeArtifact(dir, LISTING, CONTENTS);
  problems = [];
  vi.spyOn(console, "error").mockImplementation((line: unknown) => void problems.push(String(line)));
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const ready = (expected: unknown): Promise<boolean> => tenantFilesReady(dir, "lora1", FILES, expected as ArtifactManifest);

describe("an installed adapter against the listing's manifest", () => {
  it.each<[string, Partial<ArtifactManifest>]>([
    ["base artifact", { base: { ...BASE, artifactId: "base2" } }],
    ["adapterOf", { adapterOf: "base2" }],
    ["base repository", { base: { hfRepo: "Qwen/Qwen3-0.6B", revision: "r1", fingerprint: "sha256:f" } }],
    ["base revision", { base: { ...BASE, revision: "r2" } }],
    ["base fingerprint", { base: { ...BASE, fingerprint: "sha256:g" } }],
    ["architecture", { architecture: "llama" }],
  ])("regression: the same files with another %s are not ready", async (_field, change) => {
    expect(await ready(STORED)).toBe(true);
    expect(await ready({ ...STORED, ...change })).toBe(false);
  });

  it("regression: a reordered file list and harmless metadata keep it ready", async () => {
    expect(await ready({ ...STORED, files: [...STORED.files].reverse() })).toBe(true);
    expect(
      await ready({
        ...STORED,
        license: "mit",
        traceId: "0123456789abcdef0123456789abcdef",
        provenance: { jobId: "j1" },
        metrics: { suite: "held-out", rows: 3, metrics: { exact: 0.5 }, scored: true, engine: "bfi", artifactDigest: "d" },
      }),
    ).toBe(true);
    expect(problems).toEqual([]);
  });

  const [weights, config] = STORED.files;
  it.each<[string, unknown]>([
    ["a file listed twice", [weights, weights]],
    ["a file listed twice beside the rest", [weights, config, weights]],
    ["an entry that is no object", [weights, null]],
    ["an entry without a digest", [weights, { ...config, sha256: undefined }]],
    ["a list that is no array", "adapter_config.json"],
  ])("regression: an expected manifest with %s is refused before it is compared, and reported", async (_what, files) => {
    expect(await ready({ ...STORED, files })).toBe(false);
    expect(problems).toEqual([expect.stringContaining("tenant model lora1: the listing's manifest ")]);
  });
});

describe("a listing whose adapter moved to another base", () => {
  it("regression: the download rewrites the manifest without fetching the files again, and the adapter is ready", async () => {
    storeArtifact(dir, { id: "base2", format: "gguf" }, { "model.gguf": "WEIGHT" });
    const base2 = { id: "base2", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
    const rows = tenantCatalogRows([base2, { ...LISTING, baseArtifactId: "base2", files: STORED.files }]);
    const ref = rows.find((row) => row.model === "tenant-lora1")!.ref;
    const moved: ArtifactManifest = { ...STORED, base: { ...BASE, artifactId: "base2" } };
    const tenantFetch = vi.fn();
    const store = createFileModelStore(dir, vi.fn(), { rows: () => rows, tenantFetch, manifestOf: manifestsOf(moved, manifestFor(base2, { "model.gguf": "WEIGHT" })) });
    expect(await store.status(ref)).toBe("absent");
    await store.download(ref);
    expect(tenantFetch).not.toHaveBeenCalled();
    expect(JSON.parse(readFileSync(path.join(dir, "tenant", "lora1", "manifest.json"), "utf8"))).toEqual(moved);
    expect(await store.status(ref)).toBe("ready");
  });
});
