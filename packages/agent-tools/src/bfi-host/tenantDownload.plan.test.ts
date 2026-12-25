import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { tenantRowsOfManifests } from "@seanhogg/builderforce-local-inference";
import { downloadTenantArtifact, type TenantDownloadDeps } from "./tenantDownload.js";
import { manifestFor, sha256Hex } from "./tenantManifest.testUtil.js";

/**
 * The download plan of a tenant row (`tenantDownload.ts`): the manifest is resolved before the
 * span opens, so the span rides the manifest's journey trace, and the manifest must list exactly
 * the row's files — the sidecar written last never claims a file that was not downloaded.
 */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-tplan-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const MANIFEST_TRACE = "0123456789abcdef0123456789abcdef";
const LISTING = { id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
const LEGACY = manifestFor(LISTING, { "model.gguf": "WEIGHT" });
const [ROW] = tenantRowsOfManifests([LEGACY]);

/** A store whose artifact folder exists, as the transfer leaves it before the manifest is written. */
const storeDir = (): string => {
  const dir = tempDir();
  mkdirSync(path.join(dir, "tenant", "art1"), { recursive: true });
  return dir;
};

const deps = (manifest: unknown, spans: OwnModelSpan[]): TenantDownloadDeps => ({
  dir: storeDir(),
  manifestOf: () => manifest as never,
  postSpan: (span) => spans.push(span),
  spanHost: "vsix",
});

describe("downloadTenantArtifact plan", () => {
  it("regression: the span rides the manifest's traceId when the row carries none", async () => {
    const spans: OwnModelSpan[] = [];
    const transfer = vi.fn(async () => {});
    await downloadTenantArtifact(ROW!, deps({ ...LEGACY, traceId: MANIFEST_TRACE }, spans), transfer);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ kind: "own_model.download", traceId: MANIFEST_TRACE, attributes: { outcome: "verified" } });
  });

  it("regression: a manifest listing a file the row lacks is refused, and the refusal still posts its span on the manifest's trace", async () => {
    const spans: OwnModelSpan[] = [];
    const extra = { path: "extra.bin", sha256: sha256Hex("X"), bytes: 1, digestAlg: "sha256" as const };
    const manifest = { ...LEGACY, traceId: MANIFEST_TRACE, files: [...LEGACY.files, extra] };
    const transfer = vi.fn(async () => {});
    await expect(downloadTenantArtifact(ROW!, deps(manifest, spans), transfer)).rejects.toThrow(
      "tenant_manifest_invalid: extra.bin is not in the row",
    );
    expect(transfer).not.toHaveBeenCalled();
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ kind: "own_model.download", traceId: MANIFEST_TRACE, attributes: { outcome: "failed" } });
  });

  it("regression: with no trace on the manifest or the row, one is minted for the span", async () => {
    const spans: OwnModelSpan[] = [];
    await downloadTenantArtifact(ROW!, deps({ ...LEGACY, traceId: null }, spans), async () => {});
    expect(spans[0]!.traceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it("regression: repeated manifest paths are refused before transfer", async () => {
    const transfer = vi.fn();
    await expect(downloadTenantArtifact(ROW!, deps({ ...LEGACY, files: [...LEGACY.files, ...LEGACY.files] }, []), transfer))
      .rejects.toThrow("tenant_manifest_invalid: duplicate file");
    expect(transfer).not.toHaveBeenCalled();
  });

  it("regression: an unavailable manifest is refused with a span", async () => {
    const spans: OwnModelSpan[] = [];
    await expect(downloadTenantArtifact(ROW!, deps(undefined, spans), async () => {})).rejects.toThrow(/tenant_manifest_unavailable/);
    expect(spans[0]).toMatchObject({ attributes: { outcome: "failed" } });
  });
});
