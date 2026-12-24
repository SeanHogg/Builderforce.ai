import { describe, expect, it, vi } from "vitest";
import { TENANT_ARTIFACTS_PATH, createTenantModelRows, type TenantArtifactView } from "./tenantModelRows";

const GGUF: TenantArtifactView = {
  id: "art1",
  format: "gguf",
  traceId: "a".repeat(32),
  manifest: { files: [{ path: "model.gguf", bytes: 2_048 }] },
};

/**
 * A listing whose FIRST store-status read is held open until `release()` and then answers what
 * the store held when it began (absent); every later status read answers the store as it is now.
 */
function heldStore() {
  const ready = new Set<string>();
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => { release = resolve; });
  let artifactReads = 0;
  let statusReads = 0;
  const fetchJson = vi.fn(async (path: string) => {
    if (path !== TENANT_ARTIFACTS_PATH) return { models: [] } as never;
    artifactReads += 1;
    return { artifacts: [GGUF] } as never;
  });
  const status = vi.fn(async (ref: string) => {
    statusReads += 1;
    if (statusReads === 1) {
      await held;
      return "absent" as const;
    }
    return ready.has(ref) ? ("ready" as const) : ("absent" as const);
  });
  return { ready, release: () => release(), fetchJson, status, reads: () => artifactReads, statusReads: () => statusReads };
}

const REF = "local/bfi/tenant-art1";

describe("TenantModelRows.refreshAfterChange", () => {
  it("regression: a refresh after a download, while a pre-download read is in flight, ends with the downloaded rows", async () => {
    const store = heldStore();
    const rows = createTenantModelRows({ fetchJson: store.fetchJson, status: store.status, report: vi.fn() });
    // A read that began BEFORE the download finished: it is reading the store's status now.
    const before = rows.refresh(true);
    await vi.waitFor(() => expect(store.statusReads()).toBe(1));

    // The download lands; the offer asks for rows that include it.
    store.ready.add(REF);
    const after = rows.refreshAfterChange();
    store.release();

    await before;
    expect(await after).toBe(true);
    expect(rows.localModels().map((m) => [m.ref, m.state])).toEqual([[REF, "ready"]]);
    expect(store.reads()).toBe(2);
  });

  it("concurrent calls behind one in-flight read share ONE follow-up read", async () => {
    const store = heldStore();
    const rows = createTenantModelRows({ fetchJson: store.fetchJson, status: store.status, report: vi.fn() });
    const before = rows.refresh(true);
    await vi.waitFor(() => expect(store.statusReads()).toBe(1));
    const a = rows.refreshAfterChange();
    const b = rows.refreshAfterChange();
    expect(b).toBe(a);
    store.release();
    await Promise.all([before, a, b]);
    expect(store.reads()).toBe(2);
  });

  it("with nothing in flight it is one forced read", async () => {
    const store = heldStore();
    store.release();
    const rows = createTenantModelRows({ fetchJson: store.fetchJson, status: store.status, report: vi.fn() });
    expect(await rows.refreshAfterChange()).toBe(true);
    expect(store.reads()).toBe(1);
  });
});
