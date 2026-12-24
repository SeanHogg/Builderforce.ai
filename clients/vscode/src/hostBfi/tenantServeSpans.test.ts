import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { localCatalogModel, tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { withTenantServeSpans } from "./tenantServeSpans";

const TRACE = "a".repeat(32);
const ROWS = tenantCatalogRows([{ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 1_234 }], traceId: TRACE }]);
const TENANT = ROWS[0]!.ref;
const BONSAI = "local/bfi/bonsai-1.7b-q1_0";

function fakeStore(ready: Set<string>, fail?: Error): FileModelStore {
  return {
    status: vi.fn(async (ref: string) => (ready.has(ref) ? ("ready" as const) : ("absent" as const))),
    anyReady: vi.fn(async () => false),
    open: vi.fn(),
    download: vi.fn(async (ref: string) => {
      if (fail) throw fail;
      ready.add(ref);
    }),
    remove: vi.fn(),
  };
}

function harness(store: FileModelStore) {
  const spans: OwnModelSpan[] = [];
  let t = 1_000;
  const wrapped = withTenantServeSpans(store, {
    rowOf: (ref) => localCatalogModel(ref) ?? ROWS.find((r) => r.ref === ref),
    post: (span) => spans.push(span),
    clock: () => (t += 10),
    mintTrace: () => "b".repeat(32),
  });
  return { wrapped, spans };
}

describe("withTenantServeSpans — the own_model.serve span of a tenant download", () => {
  it("regression: a successful tenant download emits ONE serve span with the artifact trace and the stage metrics", async () => {
    const store = fakeStore(new Set());
    const { wrapped, spans } = harness(store);
    await wrapped.download(TENANT);
    expect(store.download).toHaveBeenCalledTimes(1);
    expect(spans).toHaveLength(1);
    const span = spans[0]!;
    expect(span.kind).toBe("own_model.serve");
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.model).toBe("tenant-art1");
    expect(span.attributes).toMatchObject({ engine: "bfi", host: "vsix", residentBytes: 1_234, cacheHit: false });
    expect(span.attributes.loadMs).toBeGreaterThan(0);
  });

  it("regression: a failed tenant download still emits its span, with the error, and rethrows", async () => {
    const store = fakeStore(new Set(), new Error("download_failed: HTTP 503"));
    const { wrapped, spans } = harness(store);
    await expect(wrapped.download(TENANT)).rejects.toThrow("download_failed: HTTP 503");
    expect(spans).toHaveLength(1);
    expect(spans[0]!.kind).toBe("own_model.serve");
    expect(spans[0]!.error).toBe("download_failed: HTTP 503");
    expect(spans[0]!.attributes).toMatchObject({ host: "vsix", cacheHit: false });
  });

  it("a model already in the shared store is a cache hit: nothing downloads, the span says so", async () => {
    const store = fakeStore(new Set([TENANT]));
    const { wrapped, spans } = harness(store);
    await wrapped.download(TENANT);
    expect(store.download).not.toHaveBeenCalled();
    expect(spans[0]!.attributes.cacheHit).toBe(true);
  });

  it("a row without a trace id gets a fresh one", async () => {
    const rows = tenantCatalogRows([{ id: "art2", format: "gguf", files: [{ path: "m.gguf", bytes: 1 }] }]);
    const spans: OwnModelSpan[] = [];
    const wrapped = withTenantServeSpans(fakeStore(new Set()), { rowOf: (ref) => rows.find((r) => r.ref === ref), post: (s) => spans.push(s), mintTrace: () => "c".repeat(32) });
    await wrapped.download(rows[0]!.ref);
    expect(spans[0]!.traceId).toBe("c".repeat(32));
  });

  it("catalog rows pass straight through with no span", async () => {
    const store = fakeStore(new Set());
    const { wrapped, spans } = harness(store);
    await wrapped.download(BONSAI);
    expect(store.download).toHaveBeenCalledWith(BONSAI, undefined, undefined);
    expect(spans).toEqual([]);
  });
});
