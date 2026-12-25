import { describe, expect, it } from "vitest";
import { tenantRoutingOf } from "./tenantRouting";
import { tenantRowsOf, tenantTraceId, type TenantArtifactView } from "./tenantModelRows";

/**
 * The routing facts of the tenant's local rows: roles from the registered models (`roles`, else
 * `params.roles`, unioned per artifact) and `promoted` from the artifact listing.
 */
const GGUF: TenantArtifactView = {
  id: "art1",
  format: "gguf",
  traceId: "a".repeat(32),
  promoted: true,
  manifest: { files: [{ path: "model.gguf", bytes: 2_048 }] },
};
const OTHER: TenantArtifactView = { id: "art2", format: "gguf", promoted: false, manifest: { files: [{ path: "m.gguf", bytes: 10 }] } };

describe("tenantRoutingOf", () => {
  it("reads roles and promoted per row, with the row trace", () => {
    const rows = tenantRowsOf([GGUF, OTHER], []);
    const routing = tenantRoutingOf(rows, [GGUF, OTHER], [
      { artifactId: "art1", roles: ["code"] },
      { artifactId: "art2", params: { roles: ["plan"] } },
    ]);
    expect(routing).toEqual([
      { ref: "local/bfi/tenant-art1", artifactId: "art1", roles: ["code"], promoted: true, traceId: "a".repeat(32) },
      { ref: "local/bfi/tenant-art2", artifactId: "art2", roles: ["plan"], promoted: false, traceId: tenantTraceId("art2") },
    ]);
  });

  it("unions the roles of every registered model over one artifact, without repeats", () => {
    const rows = tenantRowsOf([GGUF], []);
    const routing = tenantRoutingOf(rows, [GGUF], [
      { artifactId: "art1", roles: ["code", "plan"] },
      { artifactId: "art1", roles: ["plan", "review", 7] },
    ]);
    expect(routing[0]!.roles).toEqual(["code", "plan", "review"]);
  });

  it("regression: a listing with no promoted flag reads as not promoted (never routed by default)", () => {
    const unflagged: TenantArtifactView = { ...GGUF, promoted: undefined };
    const rows = tenantRowsOf([unflagged], []);
    expect(tenantRoutingOf(rows, [unflagged], [{ artifactId: "art1", roles: ["code"] }])[0]!.promoted).toBe(false);
  });

  it("a model with no roles opts into none", () => {
    const rows = tenantRowsOf([GGUF], []);
    expect(tenantRoutingOf(rows, [GGUF], [{ artifactId: "art1" }])[0]!.roles).toEqual([]);
  });
});
