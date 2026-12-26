import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { formatLocalModelRef, tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { tenantSpanTraceId, tenantTracesOf, withTenantDecodeSpans, withTenantServeSpans, type ChatEngine } from "./tenantServeSpans";

/**
 * An OLDER artifact — its manifest on disk carries no trace — keeps ONE journey trace across the
 * host and its worker: the worker gets each artifact's host-memoized trace at spawn
 * (`HostBfiWorkerData.tenantTraces`) and its serve span rides it, instead of minting a new trace
 * per spawn.
 */
const HOST_TRACE = "e".repeat(32);
const LISTED = tenantCatalogRows([{ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 4_096 }], traceId: HOST_TRACE }]);
// What the worker rebuilds from the older manifest: the same artifact, no trace.
const FROM_DISK = tenantCatalogRows([{ id: "art1", format: "gguf", files: [{ path: "model.gguf", bytes: 4_096 }] }]);
const MODEL = FROM_DISK[0]!.model;

const engine: ChatEngine = {
  async chatCompletions() {
    return (async function* () {
      yield { choices: [{ delta: { content: "hi" } }] };
    })();
  },
};

describe("tenantTracesOf", () => {
  it("maps each tenant row's artifact to its trace, skipping rows with none", () => {
    expect(tenantTracesOf([...LISTED, ...tenantCatalogRows([{ id: "art2", format: "gguf", files: [{ path: "m.gguf", bytes: 1 }] }])])).toEqual({ art1: HOST_TRACE });
  });
});

describe("tenantSpanTraceId", () => {
  it("prefers the row's own trace, then the host's memoized one, then a minted one", () => {
    const mintTrace = vi.fn(() => "d".repeat(32));
    expect(tenantSpanTraceId(LISTED[0]!, { traceOf: () => "f".repeat(32), mintTrace })).toBe(HOST_TRACE);
    expect(tenantSpanTraceId(FROM_DISK[0]!, { traceOf: (id) => (id === "art1" ? HOST_TRACE : undefined), mintTrace })).toBe(HOST_TRACE);
    expect(tenantSpanTraceId(FROM_DISK[0]!, { traceOf: () => undefined, mintTrace })).toBe("d".repeat(32));
  });
});

describe("an older artifact's serve spans share the host's trace", () => {
  it("regression: the worker's first-decode span rides the host-memoized trace, not a per-spawn mint", async () => {
    const traces = tenantTracesOf(LISTED);
    const spans: OwnModelSpan[] = [];
    const wrapped = withTenantDecodeSpans(engine, {
      rowOf: (ref) => FROM_DISK.find((r) => r.ref === ref),
      ref: (model) => formatLocalModelRef("bfi", model),
      post: (span) => spans.push(span),
      traceOf: (artifactId) => traces[artifactId],
      mintTrace: () => "d".repeat(32),
    });
    for await (const _ of await wrapped.chatCompletions({ model: MODEL })) void _;
    expect(spans.map((s) => s.traceId)).toEqual([HOST_TRACE]);
  });

  it("regression: after a workspace switch under a live worker, the first decode is recorded on the new trace, once per trace", async () => {
    let trace: string | undefined = HOST_TRACE;
    const spans: OwnModelSpan[] = [];
    let minted = 0;
    const wrapped = withTenantDecodeSpans(engine, {
      rowOf: (ref) => FROM_DISK.find((r) => r.ref === ref),
      ref: (model) => formatLocalModelRef("bfi", model),
      post: (span) => spans.push(span),
      traceOf: () => trace,
      mintTrace: () => String(++minted).repeat(32),
    });
    const decodeTwice = async () => {
      for (let i = 0; i < 2; i++) for await (const _ of await wrapped.chatCompletions({ model: MODEL })) void _;
    };
    await decodeTwice();
    // The host emptied the map at the switch: recorded once on a minted trace, never on the ended session's.
    trace = undefined;
    await decodeTwice();
    trace = "f".repeat(32);
    await decodeTwice();
    expect(spans.map((s) => s.traceId)).toEqual([HOST_TRACE, "1".repeat(32), "f".repeat(32)]);
  });

  it("regression: the host's download span of the same artifact rides that trace too", async () => {
    const spans: OwnModelSpan[] = [];
    const store = {
      status: vi.fn(async () => "absent" as const),
      anyReady: vi.fn(),
      open: vi.fn(),
      download: vi.fn(async () => undefined),
      remove: vi.fn(),
    } as unknown as FileModelStore;
    const wrapped = withTenantServeSpans(store, {
      rowOf: (ref) => FROM_DISK.find((r) => r.ref === ref),
      post: (span) => spans.push(span),
      traceOf: (artifactId) => tenantTracesOf(LISTED)[artifactId],
    });
    await wrapped.download(FROM_DISK[0]!.ref, () => undefined);
    expect(spans.map((s) => s.traceId)).toEqual([HOST_TRACE]);
  });
});
