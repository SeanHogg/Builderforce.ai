import { describe, expect, it, vi } from "vitest";
import type { OwnModelSpan } from "@builderforce/model-artifact";
import { formatLocalModelRef, tenantCatalogRows } from "@seanhogg/builderforce-local-inference";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { createHostPageEngineBridge } from "../panels/pageEngineBridge";
import { createTenantTraceMap, HOST_BFI_REPORT_FRAME, HOST_BFI_SPAN_FRAME, HOST_BFI_TRACES_FRAME, type HostBfiWorkerData } from "./protocol";
import { installHostBfiRuntime } from "./runtime";
import { withTenantDecodeSpans } from "./tenantServeSpans";
import { createWorkerSpans } from "./workerSpans";

/**
 * The tenant's own models on the host worker: a downloaded tenant row attaches the port like
 * a catalog row (a LoRA adapter too: bfi loads it over its base), and the worker's first-decode
 * span frame goes to the span poster, never to the engine protocol.
 */

const ROWS = tenantCatalogRows([
  { id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }] },
  { id: "lora1", format: "lora-adapter", baseArtifactId: "base1", files: [{ path: "adapter.safetensors", bytes: 5 }] },
]);
const BASE = ROWS.find((r) => r.model.includes("base1"))!.ref;
const ADAPTER = ROWS.find((r) => r.model.includes("lora1"))!.ref;

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function fakeStore(initial: string[]): FileModelStore {
  const files = new Set(initial);
  return {
    status: vi.fn(async (ref: string) => (files.has(ref) ? ("ready" as const) : ("absent" as const))),
    anyReady: vi.fn(async (refs: readonly string[]) => refs.some((r) => files.has(r))),
    open: vi.fn(),
    download: vi.fn(async (ref: string) => void files.add(ref)),
    remove: vi.fn(async (ref: string) => void files.delete(ref)),
  };
}

function fakeSpawn() {
  const handlers = new Map<string, (value: unknown) => void>();
  const spawn = vi.fn((_script: string, _data: unknown) => ({
    postMessage: vi.fn(),
    on: (event: string, handler: (value: unknown) => void) => void handlers.set(event, handler),
    terminate: vi.fn(async () => 0),
  })) as never;
  return { spawn, handlers };
}

describe("installHostBfiRuntime — tenant rows", () => {
  it("regression: a downloaded tenant gguf attaches the bfi port", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const store = fakeStore([BASE]);
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store, spawn: fakeSpawn().spawn, tenantRows: () => ROWS });
    await flush();
    expect(store.anyReady).toHaveBeenCalledWith(expect.arrayContaining([BASE]));
    expect(bridge.connected("bfi")).toBe(true);
  });

  it("regression: a downloaded adapter (ready only with its base) attaches the port: bfi loads adapters", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const store = fakeStore([ADAPTER]);
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store, spawn: fakeSpawn().spawn, tenantRows: () => ROWS });
    await flush();
    expect(store.anyReady).toHaveBeenCalledWith(expect.arrayContaining([ADAPTER]));
    expect(bridge.connected("bfi")).toBe(true);
  });

  it("an unreadable cache is reported and reads as not ready", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const store = fakeStore([]);
    store.anyReady = vi.fn(async () => {
      throw new Error("EACCES");
    });
    const report = vi.fn();
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store, spawn: fakeSpawn().spawn, report });
    await flush();
    expect(report).toHaveBeenCalledWith(expect.stringContaining("EACCES"));
    expect(bridge.connected("bfi")).toBe(false);
  });

  it("regression: the worker's span frame goes to postSpan and never to the bridge", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const receive = vi.spyOn(bridge, "receive");
    const posted: OwnModelSpan[] = [];
    const { spawn, handlers } = fakeSpawn();
    installHostBfiRuntime({
      extensionPath: "/ext",
      storagePath: "/s",
      bridge,
      store: fakeStore([BASE]),
      spawn,
      tenantRows: () => ROWS,
      postSpan: (span) => posted.push(span),
    });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const onMessage = handlers.get("message");
    expect(onMessage).toBeDefined();
    const span = { kind: "own_model.serve", traceId: "a".repeat(32) } as unknown as OwnModelSpan;
    onMessage!({ type: HOST_BFI_SPAN_FRAME, span });
    expect(posted).toEqual([span]);
    expect(receive).not.toHaveBeenCalledWith(expect.objectContaining({ type: HOST_BFI_SPAN_FRAME }));
  });

  it("regression: a line the worker reports is written where the host reports, and never reaches the bridge", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const receive = vi.spyOn(bridge, "receive");
    const report = vi.fn();
    const { spawn, handlers } = fakeSpawn();
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store: fakeStore([BASE]), spawn, tenantRows: () => ROWS, report });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    handlers.get("message")!({ type: HOST_BFI_REPORT_FRAME, line: "[own-model] why" });
    expect(report).toHaveBeenCalledWith("[own-model] why");
    expect(receive).not.toHaveBeenCalledWith(expect.objectContaining({ type: HOST_BFI_REPORT_FRAME }));
  });

  it("regression: the worker is spawned with each tenant artifact's host-memoized trace", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const traced = tenantCatalogRows([{ id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }], traceId: "e".repeat(32) }]);
    const { spawn } = fakeSpawn();
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store: fakeStore([traced[0]!.ref]), spawn, tenantRows: () => traced });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const calls = (spawn as unknown as { mock: { calls: Array<[string, { tenantTraces?: Record<string, string> }]> } }).mock.calls;
    expect(calls[0]![1].tenantTraces).toEqual({ base1: "e".repeat(32) });
  });

  it("regression: a row listed AFTER the spawn serves on the host's trace, not a minted one", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const first = tenantCatalogRows([{ id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }], traceId: "e".repeat(32) }]);
    let rows = first;
    const { spawn } = fakeSpawn();
    const runtime = installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store: fakeStore([first[0]!.ref]), spawn, tenantRows: () => rows });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const spawned = (spawn as unknown as { mock: { calls: Array<[string, HostBfiWorkerData]>; results: Array<{ value: { postMessage: ReturnType<typeof vi.fn> } }> } }).mock;
    expect(spawned.calls).toHaveLength(1);

    // The worker's side: its trace map from the spawn data, fed every frame the host posts.
    const traces = createTenantTraceMap(spawned.calls[0]![1].tenantTraces);
    const postMessage = spawned.results[0]!.value.postMessage;

    // A model published after the spawn: the rows change and the host refreshes.
    const late = tenantCatalogRows([{ id: "late1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }], traceId: "f".repeat(32) }]);
    rows = [...first, ...late];
    await runtime.refresh();
    for (const [message] of postMessage.mock.calls) traces.receive(message);

    // The worker rebuilds the late row from its older manifest (no trace) and decodes it.
    const fromDisk = tenantCatalogRows([{ id: "late1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }] }]);
    const spans: OwnModelSpan[] = [];
    const engine = withTenantDecodeSpans(
      { chatCompletions: async (_request: { model: string }) => (async function* () { yield { choices: [{ delta: { content: "hi" } }] }; })() },
      {
        rowOf: (ref) => fromDisk.find((r) => r.ref === ref),
        ref: (model) => formatLocalModelRef("bfi", model),
        post: (span) => spans.push(span),
        traceOf: traces.traceOf,
        mintTrace: () => "0".repeat(32),
      },
    );
    for await (const chunk of await engine.chatCompletions({ model: fromDisk[0]!.model })) void chunk;
    expect(spans.map((s) => s.traceId)).toEqual(["f".repeat(32)]);
    // An unchanged list is not re-sent.
    const sent = postMessage.mock.calls.filter(([m]) => (m as { type?: string }).type === HOST_BFI_TRACES_FRAME).length;
    await runtime.refresh();
    expect(postMessage.mock.calls.filter(([m]) => (m as { type?: string }).type === HOST_BFI_TRACES_FRAME)).toHaveLength(sent);
    expect(sent).toBe(1);
  });

  it.each([["finishes", undefined], ["fails", new Error("engine trapped")]])("regression: a first decode that %s after a workspace switch is posted for the workspace it started in", async (_how, failure) => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const { spawn, handlers } = fakeSpawn();
    // Unknown at the spawn: the first token is minted later, with no session change to announce it.
    let tenantId: number | undefined;
    const posted: Array<[string, unknown]> = [];
    const runtime = installHostBfiRuntime({
      extensionPath: "/ext", storagePath: "/s", bridge, store: fakeStore([BASE]), spawn, tenantRows: () => ROWS,
      workspace: () => ({ tenantId }),
      postSpan: (span, startedIn) => void posted.push([span.kind, startedIn]),
    });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const spawned = (spawn as unknown as { mock: { calls: Array<[string, HostBfiWorkerData]>; results: Array<{ value: { postMessage: ReturnType<typeof vi.fn> } }> } }).mock;
    const postMessage = spawned.results[0]!.value.postMessage;
    // The worker's own wiring (`workerSpans.ts`): every frame the host posts, then a decode held open.
    const spans = createWorkerSpans(spawned.calls[0]![1], (frame) => handlers.get("message")!(frame));
    postMessage.mockImplementation((message: unknown) => void spans.receive(message));
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const engine = spans.wrap(
      { chatCompletions: async (_request: { model: string }) => (async function* () { await held; if (failure) throw failure; yield { choices: [{ delta: { content: "hi" } }] }; })() },
      (ref) => ROWS.find((r) => r.ref === ref),
    );
    tenantId = 1;
    void bridge.probe({ fresh: true });
    await flush();
    const stream = await engine.chatCompletions({ model: ROWS.find((r) => r.ref === BASE)!.model });
    const drained = (async () => { for await (const chunk of stream) void chunk; })().catch((e: unknown) => e);
    tenantId = 2;
    runtime.pushTenantTraces();
    expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: HOST_BFI_TRACES_FRAME, workspace: { tenantId: 2 } }));
    release();
    expect(await drained).toBe(failure);
    expect(posted).toEqual([["own_model.serve", { tenantId: 1 }]]);
  });

  it("regression: after a session reset the worker's traces are emptied at once, and its port stays attached", async () => {
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const listed = tenantCatalogRows([{ id: "base1", format: "gguf", files: [{ path: "model.gguf", bytes: 10 }], traceId: "e".repeat(32) }]);
    let rows = listed;
    const { spawn } = fakeSpawn();
    const store = fakeStore([listed[0]!.ref]);
    const runtime = installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/s", bridge, store, spawn, tenantRows: () => rows });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const spawned = (spawn as unknown as { mock: { calls: Array<[string, HostBfiWorkerData]>; results: Array<{ value: { postMessage: ReturnType<typeof vi.fn> } }> } }).mock;
    const traces = createTenantTraceMap(spawned.calls[0]![1].tenantTraces);
    expect(traces.traceOf("base1")).toBe("e".repeat(32));
    const cacheReads = vi.mocked(store.anyReady).mock.calls.length;

    rows = [];
    runtime.pushTenantTraces();
    for (const [message] of spawned.results[0]!.value.postMessage.mock.calls) traces.receive(message);
    expect(traces.traceOf("base1")).toBeUndefined();
    await flush();
    expect(vi.mocked(store.anyReady).mock.calls).toHaveLength(cacheReads);
    expect(bridge.connected("bfi")).toBe(true);
  });
});
