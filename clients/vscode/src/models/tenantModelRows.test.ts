import { describe, expect, it, vi } from "vitest";
import {
  TENANT_ARTIFACTS_PATH,
  TENANT_MODELS_PATH,
  createTenantModelRows,
  installTenantModelRows,
  tenantListingOf,
  tenantLocalModels,
  tenantPickerModel,
  tenantRowsOf,
  tenantTraceId,
  type TenantArtifactView,
} from "./tenantModelRows";

const GGUF: TenantArtifactView = {
  id: "art1",
  format: "gguf",
  architecture: "qwen3",
  traceId: "a".repeat(32),
  manifest: { files: [{ path: "model.gguf", bytes: 2_048, sha256: "f".repeat(64) }] },
};
const ADAPTER: TenantArtifactView = {
  id: "lora1",
  format: "lora-adapter",
  baseArtifactId: "art1",
  manifest: { files: [{ path: "adapter.safetensors", bytes: 64 }] },
};
const EVERMIND: TenantArtifactView = { id: "ev1", format: "evermind", manifest: { files: [{ path: "model.bin", bytes: 1 }] } };

function deps(listing: { artifacts?: TenantArtifactView[] } | undefined, ready = new Set<string>()) {
  const fetchJson = vi.fn(async (path: string) => {
    if (path === TENANT_ARTIFACTS_PATH) return listing as never;
    if (path === TENANT_MODELS_PATH) return { models: [{ name: "Support bot", artifactId: "art1" }] } as never;
    return undefined;
  });
  return {
    fetchJson,
    status: vi.fn(async (ref: string) => (ready.has(ref) ? ("ready" as const) : ("absent" as const))),
    report: vi.fn(),
  };
}

describe("tenantListingOf / tenantRowsOf", () => {
  it("maps an artifact view, with the registered model's name as the label", () => {
    const listing = tenantListingOf(GGUF, new Map([["art1", "Support bot"]]));
    expect(listing).toMatchObject({ id: "art1", format: "gguf", label: "Support bot", architecture: "qwen3", traceId: "a".repeat(32) });
    expect(listing!.files).toEqual([{ path: "model.gguf", bytes: 2_048, sha256: "f".repeat(64) }]);
  });

  it("drops a view with no id or format, and a file with no byte count", () => {
    expect(tenantListingOf({ format: "gguf" }, new Map())).toBeNull();
    expect(tenantListingOf({ id: "x", format: "gguf", manifest: { files: [{ path: "m.gguf" }] } }, new Map())!.files).toEqual([]);
  });

  it("regression: only locally servable formats become rows (an evermind artifact is served in the cloud)", () => {
    const rows = tenantRowsOf([GGUF, ADAPTER, EVERMIND], []);
    expect(rows.map((r) => r.model)).toEqual(expect.arrayContaining(["tenant-art1", "tenant-lora1"]));
    expect(rows.some((r) => r.model === "tenant-ev1")).toBe(false);
  });

  it("regression: an adapter is a row and a picker model, ready only when its status (adapter plus base) is", () => {
    const [, adapter] = tenantRowsOf([GGUF, ADAPTER], []);
    expect(adapter).toBeDefined();
    expect(tenantPickerModel(adapter!, true)).toMatchObject({ model: "tenant-lora1", state: "ready" });
    expect(tenantPickerModel(adapter!, false).state).toBe("downloadable");
  });

  it("regression: routing follows the download trace even when the listing disagrees with the manifest", () => {
    const traceId = "b".repeat(32);
    const listed = { ...GGUF, manifest: { ...GGUF.manifest, id: GGUF.id, traceId } };
    expect(tenantRowsOf([listed], [])[0]?.source).toMatchObject({ traceId });
    expect(tenantTraceId("legacy", "invalid")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("regression: a legacy artifact listed without a trace gets ONE minted trace for the session, shared by every read", () => {
    const first = tenantRowsOf([GGUF, ADAPTER], [])[1]!;
    const again = tenantRowsOf([GGUF, ADAPTER], [])[1]!;
    const trace = first.source.kind === "tenant" ? first.source.traceId : undefined;
    expect(trace).toMatch(/^[0-9a-f]{32}$/);
    expect(again.source.kind === "tenant" ? again.source.traceId : undefined).toBe(trace);
    expect(tenantTraceId("lora1")).toBe(trace);
    expect(tenantTraceId("lora1", "c".repeat(32))).toBe("c".repeat(32));
  });

  it("tenantListingOf passes adapterOf and baseHfRepo through for the base resolution", () => {
    const listing = tenantListingOf({ ...ADAPTER, adapterOf: "art1", baseHfRepo: "org/Model" }, new Map());
    expect(listing).toMatchObject({ adapterOf: "art1", baseArtifactId: "art1", baseHfRepo: "org/Model" });
  });
});

describe("createTenantModelRows", () => {
  it("regression: rows and picker models follow the tenant listing, with download state from the store", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    expect(rows.rows()).toEqual([]);
    expect(await rows.refresh()).toBe(true);
    expect(rows.rows()).toHaveLength(1);
    expect(rows.localModels()).toEqual([
      expect.objectContaining({ provider: "bfi", model: "tenant-art1", label: "Support bot", state: "downloadable" }),
    ]);
    expect(d.fetchJson).toHaveBeenCalledWith(TENANT_ARTIFACTS_PATH);
  });

  it("serves the cached answer until it is stale; force re-reads", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    await rows.refresh();
    await rows.refresh();
    expect(d.fetchJson).toHaveBeenCalledTimes(2);
    await rows.refresh(true);
    expect(d.fetchJson).toHaveBeenCalledTimes(4);
  });

  it("a downloaded model reads as ready", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    await rows.refresh();
    const ref = rows.rows()[0]!.ref;
    d.status.mockImplementation(async (r: string) => (r === ref ? "ready" : "absent"));
    expect(await rows.refresh(true)).toBe(true);
    expect(rows.localModels()[0]!.state).toBe("ready");
  });

  it("signed out: no rows", async () => {
    const rows = createTenantModelRows(deps(undefined));
    await rows.refresh();
    expect(rows.rows()).toEqual([]);
  });

  it("regression: a failed read is reported and keeps the last list", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    await rows.refresh();
    d.fetchJson.mockRejectedValue(new Error("HTTP 503"));
    expect(await rows.refresh(true)).toBe(false);
    expect(d.report).toHaveBeenCalledWith(expect.stringContaining("HTTP 503"));
    expect(rows.rows()).toHaveLength(1);
  });

  it("a store that cannot be read is reported and the model reads as not downloaded", async () => {
    const d = deps({ artifacts: [GGUF] });
    d.status.mockRejectedValue(new Error("EACCES"));
    const rows = createTenantModelRows(d);
    await rows.refresh();
    expect(rows.localModels()[0]!.state).toBe("downloadable");
    expect(d.report).toHaveBeenCalledWith(expect.stringContaining("EACCES"));
  });

  it("regression: reset drops the rows, and a read in flight for the old session is discarded", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    const pending = rows.refresh();
    rows.reset();
    expect(await pending).toBe(false);
    expect(rows.rows()).toEqual([]);
  });

  it("concurrent refreshes share one read", async () => {
    const d = deps({ artifacts: [GGUF] });
    const rows = createTenantModelRows(d);
    await Promise.all([rows.refresh(true), rows.refresh(true)]);
    expect(d.fetchJson).toHaveBeenCalledTimes(2);
  });
});

describe("installTenantModelRows / tenantLocalModels", () => {
  it("reads the installed instance, and none once uninstalled", async () => {
    const rows = createTenantModelRows(deps({ artifacts: [GGUF] }));
    await rows.refresh();
    const uninstall = installTenantModelRows(rows);
    expect(tenantLocalModels()).toHaveLength(1);
    uninstall();
    expect(tenantLocalModels()).toEqual([]);
  });
});

describe("tenant model rows — routing facts", () => {
  it("regression: a refresh reads each row's promoted flag and roles; a reset drops them", async () => {
    const d = deps({ artifacts: [{ ...GGUF, promoted: true }] });
    d.fetchJson.mockImplementation(async (path: string) => {
      if (path === TENANT_ARTIFACTS_PATH) return { artifacts: [{ ...GGUF, promoted: true }] } as never;
      return { models: [{ name: "Support bot", artifactId: "art1", roles: ["code"] }] } as never;
    });
    const rows = createTenantModelRows(d);
    await rows.refresh();
    expect(rows.routing()).toEqual([
      { ref: "local/bfi/tenant-art1", artifactId: "art1", roles: ["code"], promoted: true, traceId: "a".repeat(32) },
    ]);
    rows.reset();
    expect(rows.routing()).toEqual([]);
  });

  it("regression: a change in routing facts alone (a new promotion) counts as a change", async () => {
    let promoted = false;
    const d = deps(undefined);
    d.fetchJson.mockImplementation(async (path: string) => {
      if (path === TENANT_ARTIFACTS_PATH) return { artifacts: [{ ...GGUF, promoted }] } as never;
      return { models: [{ artifactId: "art1", roles: ["code"] }] } as never;
    });
    const rows = createTenantModelRows(d);
    await rows.refresh();
    promoted = true;
    expect(await rows.refresh(true)).toBe(true);
    expect(rows.routing()[0]!.promoted).toBe(true);
  });
});
