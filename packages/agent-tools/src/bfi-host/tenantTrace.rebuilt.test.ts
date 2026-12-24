import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { tenantRowsOfManifests, tenantRowTraceId } from "@seanhogg/builderforce-local-inference";
import { createFileModelStore } from "./modelFiles.js";
import { manifestFor, manifestsOf, storeManifest } from "./tenantManifest.testUtil.js";
import { storedTenantRows, tenantManifestProblem } from "./tenantSidecar.js";

/**
 * Trace continuity across the stored artifact (own-model spec §4a): a tenant row rebuilt from its
 * `tenant/<id>/manifest.json` carries the manifest's journey trace, so its download and serve
 * spans join the dataset → train → artifact → eval journey instead of starting a new one.
 */

const dirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "bf-ttrace-"));
  dirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const TRACE = "0123456789abcdef0123456789abcdef";
const LISTING = { id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 6 }] };
const MANIFEST = { ...manifestFor(LISTING, { "model.gguf": "WEIGHT" }), traceId: TRACE };
const LEGACY = manifestFor(LISTING, { "model.gguf": "WEIGHT" });

const body = (text: string): Response => new Response(text, { headers: { "content-length": String(Buffer.byteLength(text)) } });

describe("a tenant row rebuilt from manifest.json keeps the artifact's journey trace", () => {
  it("regression: storedTenantRows carries the manifest's traceId, and every span site's trace rule picks it", () => {
    const dir = tempDir();
    storeManifest(dir, MANIFEST);
    const [row] = storedTenantRows(dir, () => {});
    expect(row?.source).toMatchObject({ kind: "tenant", artifactId: "art1", traceId: TRACE });
    // `tenantRowTraceId` is the serve-span rule of the VSIX (`tenantServeSpans`) and agent-runtime (`onPremLocalFirst`).
    expect(tenantRowTraceId(row, () => "minted")).toBe(TRACE);
  });

  it("regression: the download span of a row rebuilt from a manifest rides the manifest's trace", async () => {
    const spans: OwnModelSpan[] = [];
    const rows = tenantRowsOfManifests([MANIFEST]);
    const store = createFileModelStore(tempDir(), vi.fn(), {
      rows: () => rows,
      tenantFetch: async () => body("WEIGHT"),
      manifestOf: manifestsOf(MANIFEST),
      postSpan: (span) => spans.push(span),
      spanHost: "vsix",
    });
    await store.download(rows[0]!.ref);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ kind: "own_model.download", traceId: TRACE, attributes: { outcome: "verified" } });
  });

  it("regression: a legacy manifest without a trace keeps the fallback (a fresh trace at the span)", () => {
    const dir = tempDir();
    storeManifest(dir, LEGACY);
    const [row] = storedTenantRows(dir, () => {});
    expect(row?.source.kind === "tenant" && row.source.traceId).toBeFalsy();
    expect(tenantRowTraceId(row, () => "minted")).toBe("minted");
  });

  it("the sidecar check refuses a traceId that is not a 32-hex trace id, and accepts a valid or absent one", () => {
    expect(tenantManifestProblem("art1", MANIFEST)).toBeUndefined();
    expect(tenantManifestProblem("art1", LEGACY)).toBeUndefined();
    expect(tenantManifestProblem("art1", { ...LEGACY, traceId: "nope" })).toMatch(/traceId/);
    expect(tenantManifestProblem("art1", { ...LEGACY, traceId: 7 })).toMatch(/traceId/);
  });
});
