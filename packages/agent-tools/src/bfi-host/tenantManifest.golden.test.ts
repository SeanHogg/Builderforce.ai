import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createArtifactDigestVerifier, isSafeArtifactPath, type ArtifactDigestAlg } from "@builderforce/model-artifact";
import { tenantManifestProblem } from "./tenantSidecar.js";
import { parseManifestBytes } from "./tenantManifestJson.js";
import { nodeSha256 } from "./fileDigest.js";

/**
 * The ONE golden file of sidecar cases (`packages/model-artifact/test-fixtures/manifest-golden.json`)
 * that every implementation of the §2 manifest check runs: these TS guards here, bfi's
 * `manifest.rs` on the Rust side. A case added there is a case both sides must agree on.
 */
interface Golden {
  paths: { valid: string[]; invalid: string[] };
  manifests: {
    valid: Array<{ folder: string; note?: string; manifest: unknown }>;
    invalid: Array<{ reason: string; folder: string; manifest: unknown }>;
    /** The sidecar's raw content: `json` text (encoded as UTF-8) or `bytes`, read as the store reads a sidecar. */
    validText: Array<{ note: string } & TextCase>;
    invalidText: Array<{ reason: string } & TextCase>;
  };
  /** Lists of file paths a manifest may, or may not, hold together; `conflict` is the pair the refusal names. */
  fileSets: { valid: Array<{ note: string; files: string[] }>; conflicting: Array<{ note: string; files: string[]; conflict: [string, string] }> };
  digestVectors: Array<{ alg: ArtifactDigestAlg; input: { utf8: string } | { byte: number; length: number }; expected: string }>;
  /** Cases JSON-through-serde cannot carry (lone surrogates), as UTF-16 code units. Rust skips them. */
  tsOnly: { pathsInvalidUtf16: number[][] };
}

type TextCase = { folder: string } & ({ json: string } | { bytes: number[] });

/** A text case's bytes: its `json` as UTF-8, or its `bytes` as written. */
const textBytes = (c: TextCase): Uint8Array => ("json" in c ? new TextEncoder().encode(c.json) : Uint8Array.from(c.bytes));

/**
 * The store's verdict on a sidecar's bytes, by the store's own two steps: {@link parseManifestBytes}
 * (a throw is a refusal), then {@link tenantManifestProblem}.
 */
function textProblem(c: TextCase): string | undefined {
  let raw: unknown;
  try {
    raw = parseManifestBytes(textBytes(c));
  } catch (e) {
    return `unparseable: ${e instanceof Error ? e.message : String(e)}`;
  }
  return tenantManifestProblem(c.folder, raw);
}

const golden = JSON.parse(readFileSync(new URL("../../../model-artifact/test-fixtures/manifest-golden.json", import.meta.url), "utf8")) as Golden;

/** Feed chunks never larger than this: a 32 MiB vector is streamed, never allocated whole. */
const CHUNK_BYTES = 1024 * 1024;

/** The vector's input as a stream of ≤ 1 MiB chunks (a repeated byte reuses one filled chunk). */
function* vectorChunks(input: Golden["digestVectors"][number]["input"]): Generator<Uint8Array> {
  if ("utf8" in input) {
    yield new TextEncoder().encode(input.utf8);
    return;
  }
  const chunk = new Uint8Array(Math.min(CHUNK_BYTES, input.length)).fill(input.byte);
  for (let left = input.length; left > 0; left -= chunk.byteLength) {
    yield left >= chunk.byteLength ? chunk : chunk.subarray(0, left);
  }
}

const vectorLength = (input: Golden["digestVectors"][number]["input"]): number =>
  "utf8" in input ? new TextEncoder().encode(input.utf8).byteLength : input.length;

describe("manifest golden cases", () => {
  it.each(golden.paths.valid)("regression: accepts the path %j", (p) => {
    expect(isSafeArtifactPath(p)).toBe(true);
  });

  it.each(golden.paths.invalid)("regression: refuses the path %j", (p) => {
    expect(isSafeArtifactPath(p)).toBe(false);
  });

  it.each(golden.tsOnly.pathsInvalidUtf16.map((units) => [units.join(","), units] as const))(
    "regression: refuses the lone-surrogate path [%s]",
    (_label, units) => {
      expect(isSafeArtifactPath(String.fromCharCode(...units))).toBe(false);
    },
  );

  it.each(golden.manifests.valid.map((c) => [c.note ?? c.folder, c] as const))("regression: accepts the manifest %s", (_label, c) => {
    expect(tenantManifestProblem(c.folder, c.manifest)).toBeUndefined();
  });

  it.each(golden.manifests.invalid.map((c) => [c.reason, c] as const))("regression: refuses the manifest with %s", (_reason, c) => {
    expect(tenantManifestProblem(c.folder, c.manifest)).toEqual(expect.any(String));
  });

  it.each(golden.manifests.validText.map((c) => [c.note, c] as const))("regression: accepts the sidecar text %s", (_label, c) => {
    expect(textProblem(c)).toBeUndefined();
  });

  it.each(golden.manifests.invalidText.map((c) => [c.reason, c] as const))("regression: refuses the sidecar text with %s", (_reason, c) => {
    expect(textProblem(c)).toEqual(expect.any(String));
  });

  /** A valid manifest listing `files`. */
  const listing = (files: readonly string[]) => ({
    id: "base1",
    tenantId: 1,
    format: "gguf",
    architecture: "qwen3",
    license: "apache-2.0",
    provenance: {},
    files: files.map((file) => ({ path: file, sha256: "a".repeat(64), bytes: 1 })),
  });

  it.each(golden.fileSets.valid.map((c) => [c.note, c] as const))("regression: accepts a manifest listing %s", (_note, c) => {
    expect(tenantManifestProblem("base1", listing(c.files))).toBeUndefined();
  });

  it.each(golden.fileSets.conflicting.map((c) => [c.note, c] as const))("regression: refuses a manifest whose files conflict: %s", (_note, c) => {
    const [first, second] = c.conflict.map((file) => JSON.stringify(file));
    expect(tenantManifestProblem("base1", listing(c.files))).toContain(`duplicate file: ${first} and ${second} `);
  });

  it.each(golden.digestVectors.map((v, i) => [i, v.alg, v] as const))(
    "regression: digest vector %i (%s) matches through the model-artifact verifier",
    async (_i, _alg, v) => {
      const verifier = createArtifactDigestVerifier(
        { path: "vector", sha256: v.expected, bytes: vectorLength(v.input), digestAlg: v.alg },
        nodeSha256,
      );
      for (const chunk of vectorChunks(v.input)) verifier.update(chunk);
      await expect(verifier.finish()).resolves.toBeUndefined();
    },
    20_000,
  );
});
