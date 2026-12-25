/**
 * Test fixtures for tenant artifacts in the file store: the §2 manifest of a listing, with each
 * file's real sha256 and size taken from the bytes the test serves, and the manifest written into
 * a store folder as a completed download leaves it.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import * as path from "node:path";
import type { ArtifactFormat, ArtifactManifest } from "@builderforce/model-artifact";
import type { TenantArtifactListing } from "@seanhogg/builderforce-local-inference";
import type { RenameRetry } from "./partFile.js";
import { TENANT_MANIFEST_SIDECAR } from "./tenantSidecar.js";

/** The store rename's Windows backoff with no real wait: a test that reaches the retry path never sleeps on timers. */
export const NO_WAIT_RENAME_RETRY: RenameRetry = { sleep: async () => undefined };

export const sha256Hex = (text: string): string => createHash("sha256").update(text).digest("hex");

/** The manifest of `listing` whose files hold `contents` (path → text): digests and sizes from the text. */
export function manifestFor(listing: TenantArtifactListing, contents: Record<string, string>): ArtifactManifest {
  const base = listing.baseArtifactId ?? listing.adapterOf;
  return {
    id: listing.id,
    tenantId: 1,
    format: listing.format as ArtifactFormat,
    architecture: listing.architecture ?? "qwen3",
    ...(base ? { base: { artifactId: base, revision: "r1", fingerprint: "sha256:f" } } : {}),
    ...(listing.adapterOf ? { adapterOf: listing.adapterOf } : {}),
    files: listing.files.map((f) => {
      const text = contents[f.path] ?? "";
      return { path: f.path, sha256: sha256Hex(text), bytes: Buffer.byteLength(text), digestAlg: "sha256" as const };
    }),
    license: "apache-2.0",
    provenance: {},
  };
}

/** `manifestOf` over a set of manifests (the `FileModelStoreOptions` reader). */
export const manifestsOf = (...manifests: ArtifactManifest[]) => (artifactId: string) => manifests.find((m) => m.id === artifactId);

/** A downloaded artifact of `contents` in the store: its files, then its manifest. */
export function storeArtifact(dir: string, listing: Omit<TenantArtifactListing, "files">, contents: Record<string, string>): void {
  const files = Object.entries(contents).map(([file, text]) => ({ path: file, bytes: text.length }));
  storeManifest(dir, manifestFor({ ...listing, files }, contents));
  for (const [file, text] of Object.entries(contents)) writeFileSync(path.join(dir, "tenant", listing.id, file), text);
}

/** A store of `ggufs` models `m0…` and `adapters` adapters `lora0…`, each over the model of its number; two files each. */
export function storeModels(dir: string, ggufs: number, adapters: number): void {
  for (let i = 0; i < ggufs; i++) storeArtifact(dir, { id: `m${i}`, format: "gguf" }, { "model.gguf": "WEIGHT", "tokenizer.json": "TOKS" });
  for (let i = 0; i < adapters; i++) {
    storeArtifact(dir, { id: `lora${i}`, format: "lora-adapter", adapterOf: `m${i}` }, { "adapter_model.safetensors": "LORA", "adapter_config.json": '{"r":8}' });
  }
}

/** Write `manifest` as its store folder's sidecar, as a completed download does. */
export function storeManifest(dir: string, manifest: ArtifactManifest): void {
  const folder = path.join(dir, "tenant", manifest.id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, TENANT_MANIFEST_SIDECAR), JSON.stringify(manifest));
}
