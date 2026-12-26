import { describe, expect, it, vi } from "vitest";
import type { LocalCatalogModel } from "@seanhogg/builderforce-local-inference";
import type { TenantCatalogSnapshot } from "@builderforce/agent-tools/node-bfi-host";
import { TENANT_ARTIFACTS_PATH, createTenantModelRows, tenantTraceId, type TenantArtifactView } from "./tenantModelRows";

/**
 * One refresh, one listing, one session: readiness is asked of the listing being read while every
 * other caller keeps the published answer, and a trace minted for a legacy artifact lives and ends
 * with the session that listed it.
 */
const view = (id: string, over: Partial<TenantArtifactView> = {}): TenantArtifactView => ({
  id,
  format: "gguf",
  manifest: { id, files: [{ path: "model.gguf", bytes: 6 }] },
  ...over,
});

const traceOf = (row: LocalCatalogModel | undefined): string | undefined => (row?.source.kind === "tenant" ? row.source.traceId : undefined);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

/** Rows whose artifact reads answer in turn from `answers`, and whose status calls record their snapshot. */
function harness(...answers: Array<TenantArtifactView[] | Promise<TenantArtifactView[]>>) {
  const snapshots: TenantCatalogSnapshot[] = [];
  const status = vi.fn(async (_ref: string, snapshot: TenantCatalogSnapshot): Promise<"absent" | "ready"> => {
    snapshots.push(snapshot);
    return "ready";
  });
  const fetchJson = async <T,>(path: string): Promise<T | undefined> =>
    (path === TENANT_ARTIFACTS_PATH ? { artifacts: await answers.shift()! } : { models: [] }) as T;
  const report = vi.fn();
  return { rows: createTenantModelRows({ fetchJson, status, report }), snapshots, status, report };
}

describe("a refresh is evaluated against its own listing", () => {
  it("regression: status gets the listing being read, while rows, models and manifests stay the published answer until the commit", async () => {
    const changed = view("art1", { manifest: { id: "art1", files: [{ path: "model.gguf", bytes: 9 }] } });
    const { rows, snapshots, status } = harness([view("art1")], [changed, view("art2")]);
    await rows.refresh();
    const published = { rows: rows.rows(), models: rows.localModels(), manifest: rows.manifestOf("art1") };

    const gate = deferred<"ready">();
    snapshots.length = 0;
    status.mockImplementation(async (_ref, snapshot) => {
      snapshots.push(snapshot);
      return gate.promise;
    });
    const pending = rows.refresh(true);
    await vi.waitFor(() => expect(snapshots).toHaveLength(2));
    expect(snapshots[1]).toBe(snapshots[0]);
    expect(snapshots[0]!.rows.map((row) => row.model)).toEqual(["tenant-art1", "tenant-art2"]);
    expect(snapshots[0]!.manifestOf("art1")).toEqual(changed.manifest);
    expect(rows.rows()).toBe(published.rows);
    expect(rows.localModels()).toBe(published.models);
    expect(rows.manifestOf("art1")).toBe(published.manifest);

    gate.resolve("ready");
    expect(await pending).toBe(true);
    expect(rows.rows()).toBe(snapshots[0]!.rows);
    expect(rows.manifestOf("art1")).toEqual(changed.manifest);
  });

  it("a reset while the status checks run cannot publish the old answer", async () => {
    const { rows, status } = harness([view("old")], [view("new")]);
    const gate = deferred<"ready">();
    status.mockImplementationOnce(() => gate.promise);
    const stale = rows.refresh();
    await vi.waitFor(() => expect(status).toHaveBeenCalledTimes(1));
    rows.reset();
    expect(await rows.refresh(true)).toBe(true);
    gate.resolve("ready");
    expect(await stale).toBe(false);
    expect(rows.rows().map((row) => row.model)).toEqual(["tenant-new"]);
    expect(rows.manifestOf("old")).toBeUndefined();
  });
});

describe("generated traces belong to one session", () => {
  it("regression: repeated reads share the trace; after a reset the same legacy id gets a new one", async () => {
    const { rows } = harness([view("legacy")], [view("legacy")], [view("legacy")]);
    await rows.refresh();
    const first = traceOf(rows.rows()[0]);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    await rows.refresh(true);
    expect(traceOf(rows.rows()[0])).toBe(first);
    expect(tenantTraceId("legacy")).toBe(first);

    rows.reset();
    await rows.refresh();
    const second = traceOf(rows.rows()[0]);
    expect(second).toMatch(/^[0-9a-f]{32}$/);
    expect(second).not.toBe(first);
    expect(tenantTraceId("legacy")).toBe(second);
  });

  it("a valid manifest trace stays authoritative in every session", async () => {
    const traceId = "d".repeat(32);
    const listed = view("traced", { traceId: "e".repeat(32), manifest: { id: "traced", traceId, files: [{ path: "model.gguf", bytes: 6 }] } });
    const { rows } = harness([listed], [listed]);
    await rows.refresh();
    expect(traceOf(rows.rows()[0])).toBe(traceId);
    rows.reset();
    await rows.refresh();
    expect(traceOf(rows.rows()[0])).toBe(traceId);
  });

  it("regression: a read that outlives a reset mints nothing for the new session", async () => {
    const late = deferred<TenantArtifactView[]>();
    const { rows, snapshots } = harness(late.promise, [view("shared-id")]);
    const stale = rows.refresh();
    rows.reset();
    // The stale read maps its rows first, so a trace it leaked would be the one the new session finds.
    late.resolve([view("shared-id")]);
    expect(await stale).toBe(false);
    const staleTrace = traceOf(snapshots[0]!.rows[0]);
    expect(staleTrace).toMatch(/^[0-9a-f]{32}$/);

    await rows.refresh();
    expect(traceOf(rows.rows()[0])).not.toBe(staleTrace);
    expect(tenantTraceId("shared-id")).toBe(traceOf(rows.rows()[0]));
  });
});
