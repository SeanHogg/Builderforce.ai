import { describe, expect, it, vi } from "vitest";
import { ArtifactDigestError, expectedArtifactDigest } from "@builderforce/model-artifact";
import { TENANT_ARTIFACTS_PATH, createTenantModelRows, tenantListingOf, tenantManifestsOf, type TenantArtifactView } from "./tenantModelRows";

/**
 * The listing's §2 manifests: the host's file store verifies a tenant download against the
 * artifact's manifest and writes it as `manifest.json` (what bfi reads), so the rows carry the
 * manifest each artifact view came with, by artifact id.
 */
const MANIFEST = {
  id: "art1",
  tenantId: 7,
  format: "gguf",
  architecture: "qwen3",
  files: [{ path: "model.gguf", bytes: 6, sha256: "f".repeat(64), digestAlg: "sha256-parts-32MiB" }],
  license: "apache-2.0",
  provenance: {},
};
const VIEW: TenantArtifactView = { id: "art1", format: "gguf", manifest: MANIFEST };

describe("tenant manifests", () => {
  it("regression: the listing's manifest is kept by artifact id; one naming another artifact is not", () => {
    const manifests = tenantManifestsOf([VIEW, { id: "art2", format: "gguf", manifest: { ...MANIFEST } }, { id: "art3", format: "gguf" }]);
    expect(manifests.get("art1")).toEqual(MANIFEST);
    expect(manifests.has("art2")).toBe(false);
    expect(manifests.has("art3")).toBe(false);
  });

  it("regression: a listing file carries its digest algorithm through", () => {
    expect(tenantListingOf(VIEW, new Map())!.files).toEqual([{ path: "model.gguf", bytes: 6, sha256: "f".repeat(64), digestAlg: "sha256-parts-32MiB" }]);
  });

  it("regression: an unknown digest algorithm is kept as listed and refused downstream, never verified as plain sha256", () => {
    const view: TenantArtifactView = { id: "art1", format: "gguf", manifest: { ...MANIFEST, files: [{ ...MANIFEST.files[0]!, digestAlg: "blake3" }] } };
    const [file] = tenantListingOf(view, new Map())!.files;
    expect(file).toEqual({ path: "model.gguf", bytes: 6, sha256: "f".repeat(64), digestAlg: "blake3" });
    let refusal: unknown;
    try {
      expectedArtifactDigest(file!);
    } catch (error) {
      refusal = error;
    }
    expect(refusal).toBeInstanceOf(ArtifactDigestError);
    expect(refusal).toMatchObject({ code: "artifact_digest_alg_missing" });
  });

  it("regression: the rows answer manifestOf from the last listing, and forget it on reset", async () => {
    const fetchJson = vi.fn(async (path: string) => (path === TENANT_ARTIFACTS_PATH ? ({ artifacts: [VIEW] } as never) : undefined));
    const rows = createTenantModelRows({ fetchJson, status: async () => "absent", report: vi.fn() });
    expect(rows.manifestOf("art1")).toBeUndefined();
    await rows.refresh();
    expect(rows.manifestOf("art1")).toEqual(MANIFEST);
    rows.reset();
    expect(rows.manifestOf("art1")).toBeUndefined();
  });
});
