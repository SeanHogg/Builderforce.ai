import { describe, expect, it, vi } from "vitest";
import { createHostPageEngineBridge } from "../panels/pageEngineBridge";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { HOST_BFI_GPU_REFUSED_FRAME, HOST_BFI_PREWARM_ID } from "./protocol";
import { installHostBfiRuntime } from "./runtime";

/**
 * `bfi` on the host: the worker joins the bridge — for `bfi` only — exactly while its
 * file cache holds a model, starts only when first asked, follows the downloads and
 * removals the webview's model store makes in that cache, and its refreshes never race.
 */

const BONSAI = "local/bfi/bonsai-1.7b-q1_0";
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function fakeStore(initial: string[] = []): FileModelStore & { files: Set<string> } {
  const files = new Set(initial);
  return {
    files,
    status: vi.fn(async (ref: string) => (files.has(ref) ? ("ready" as const) : ("absent" as const))),
    anyReady: vi.fn(async (refs: readonly string[]) => refs.some((r) => files.has(r))),
    open: vi.fn(),
    download: vi.fn(async (ref: string) => void files.add(ref)),
    remove: vi.fn(async (ref: string) => void files.delete(ref)),
  };
}

function fakeSpawn() {
  const workers: Array<{ posted: unknown[]; terminate: ReturnType<typeof vi.fn>; say(message: unknown): void }> = [];
  const spawn = vi.fn((_script: string, _data: unknown) => {
    const heard: Array<(message: unknown) => void> = [];
    const w = { posted: [] as unknown[], terminate: vi.fn(async () => 0), say: (message: unknown) => heard.forEach((hear) => hear(message)) };
    workers.push(w);
    const on = vi.fn((event: string, hear: (message: unknown) => void) => void (event === "message" && heard.push(hear)));
    return { postMessage: (m: unknown) => w.posted.push(m), on, terminate: w.terminate } as never;
  });
  return { spawn, workers };
}

const options = (store: FileModelStore, spawn: ReturnType<typeof fakeSpawn>["spawn"]) => ({
  extensionPath: "/ext",
  storagePath: "/storage",
  bridge: createHostPageEngineBridge({ probeTimeoutMs: 20 }),
  store,
  spawn,
});

describe("installHostBfiRuntime", () => {
  it("attaches for bfi only once a model is cached, and starts no worker until asked", async () => {
    const { spawn, workers } = fakeSpawn();
    const o = options(fakeStore([BONSAI]), spawn);
    installHostBfiRuntime(o);
    await flush();
    expect(o.bridge.connected("bfi")).toBe(true);
    expect(o.bridge.connected("webllm")).toBe(false);
    expect(spawn).not.toHaveBeenCalled();
    void o.bridge.probe({ fresh: true });
    await flush();
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0]![0]).toMatch(/bfiHostWorker\.js$/);
    expect(workers[0]!.posted).toContainEqual(expect.objectContaining({ type: "pageEngine.probe", runtime: "bfi" }));
  });

  it("stays detached with an empty cache", async () => {
    const { spawn } = fakeSpawn();
    const o = options(fakeStore(), spawn);
    installHostBfiRuntime(o);
    await flush();
    expect(o.bridge.connected("bfi")).toBe(false);
  });

  it("re-attaches when the webview's model store downloads into the host cache, and detaches on removal", async () => {
    const { spawn, workers } = fakeSpawn();
    const store = fakeStore();
    const o = options(store, spawn);
    const runtime = installHostBfiRuntime(o);
    await flush();
    expect(o.bridge.connected("bfi")).toBe(false);
    const io = { respond: vi.fn(), post: vi.fn() };
    runtime.files.handle({ type: "modelFile.download", id: "r1", ref: BONSAI, handle: "d-1" }, io);
    await flush();
    expect(store.download).toHaveBeenCalledWith(BONSAI, expect.any(Function), expect.any(AbortSignal));
    expect(io.post).toHaveBeenCalledWith(expect.objectContaining({ type: "modelFile.downloaded", ok: true }));
    expect(o.bridge.connected("bfi")).toBe(true);
    void o.bridge.probe({ fresh: true });
    await flush();
    runtime.files.handle({ type: "modelFile.remove", id: "r2", ref: BONSAI }, io);
    await flush();
    expect(store.remove).toHaveBeenCalledWith(BONSAI);
    expect(o.bridge.connected("bfi")).toBe(false);
    expect(workers[0]!.terminate).toHaveBeenCalled();
  });

  it("serializes overlapping refreshes: one runs, exactly one follow-up queues, one port attaches", async () => {
    const { spawn } = fakeSpawn();
    const store = fakeStore([BONSAI]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let reads = 0;
    store.anyReady = vi.fn(async (refs: readonly string[]) => {
      reads++;
      if (reads === 2) await gate;
      return refs.some((r) => store.files.has(r));
    });
    const o = options(store, spawn);
    const attach = vi.spyOn(o.bridge, "attach");
    const runtime = installHostBfiRuntime(o);
    await flush();
    const a = runtime.refresh(); // read 2, held at the gate
    const b = runtime.refresh(); // queued
    const c = runtime.refresh(); // joins the queued one
    expect(b).toBe(c);
    release();
    await Promise.all([a, b, c]);
    expect(reads).toBe(3);
    expect(attach).toHaveBeenCalledTimes(1);
    expect(o.bridge.connected("bfi")).toBe(true);
  });

  it("regression: a cache that cannot be read is reported and leaves the running worker attached", async () => {
    const { spawn, workers } = fakeSpawn();
    const store = fakeStore([BONSAI]);
    const o = options(store, spawn);
    const report = vi.fn();
    const runtime = installHostBfiRuntime({ ...o, report });
    await flush();
    void o.bridge.probe({ fresh: true });
    await flush();
    store.anyReady = vi.fn(async () => Promise.reject(new Error("EIO: i/o error")));
    await runtime.refresh();
    expect(report).toHaveBeenCalledWith("[bfi] model cache unreadable: EIO: i/o error");
    expect(o.bridge.connected("bfi")).toBe(true);
    expect(workers[0]!.terminate).not.toHaveBeenCalled();
  });

  it("regression: a model the worker's GPU refused is named in the host's support record, until the worker stops", async () => {
    const { spawn, workers } = fakeSpawn();
    const store = fakeStore([BONSAI]);
    const o = options(store, spawn);
    const receive = vi.spyOn(o.bridge, "receive");
    const runtime = installHostBfiRuntime(o);
    await flush();
    void o.bridge.probe({ fresh: true });
    await flush();
    workers[0]!.say({ type: HOST_BFI_GPU_REFUSED_FRAME, ref: BONSAI });
    expect((await runtime.support()).gpuRefused).toEqual([BONSAI]);
    expect(receive).not.toHaveBeenCalled();
    await store.remove(BONSAI);
    await runtime.refresh();
    expect((await runtime.support()).gpuRefused ?? []).toEqual([]);
  });

  it("attaches nothing when disposed while a refresh is reading the cache", async () => {
    const { spawn } = fakeSpawn();
    const store = fakeStore([BONSAI]);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    store.anyReady = vi.fn(async () => {
      await gate;
      return true;
    });
    const o = options(store, spawn);
    const runtime = installHostBfiRuntime(o);
    runtime.dispose();
    release();
    await flush();
    expect(o.bridge.connected("bfi")).toBe(false);
  });

  it("answers the webview picker's modelFile.support with the host's CPU record, without starting the worker", async () => {
    const { spawn } = fakeSpawn();
    const o = options(fakeStore(), spawn);
    const runtime = installHostBfiRuntime(o);
    const io = { respond: vi.fn(), post: vi.fn() };
    runtime.files.handle({ type: "modelFile.support", id: "s1" }, io);
    await flush();
    expect(io.respond).toHaveBeenCalledWith("s1", true, expect.objectContaining({ backends: expect.objectContaining({ cpu: expect.objectContaining({ deviceMemoryBytes: expect.any(Number) }) }) }));
    expect(spawn).not.toHaveBeenCalled();
  });

  it("a download of a model only the CPU fits lands in the host cache and attaches the host worker", async () => {
    const { spawn } = fakeSpawn();
    const store = fakeStore();
    const o = options(store, spawn);
    const runtime = installHostBfiRuntime(o);
    await flush();
    const EIGHT = "local/bfi/bonsai-8b-q1_0";
    runtime.files.handle({ type: "modelFile.download", id: "r1", ref: EIGHT, handle: "d-8" }, { respond: vi.fn(), post: vi.fn() });
    await flush();
    expect(store.files.has(EIGHT)).toBe(true);
    expect(o.bridge.connected("bfi")).toBe(true);
  });

  describe("with the native engine shipped", () => {
    const NATIVE_SUPPORT = { supported: true, f16: true, maxBufferBytes: 2 ** 31, backends: { cpu: { supported: true, simd: false, threads: 16, kvBudgetBytes: 2 ** 31, maxMemoryBytes: 2 ** 34, deviceMemoryBytes: 2 ** 35 } } };
    const nativeModule = { BfiEngine: { create: vi.fn(), support: vi.fn(async () => NATIVE_SUPPORT), contextFor: vi.fn(() => 0) } };

    it("prewarms cached Bonsai once through the same native worker without waiting for an answer", async () => {
      const { spawn, workers } = fakeSpawn();
      const store = fakeStore([BONSAI]);
      const o = options(store, spawn);
      const receive = vi.spyOn(o.bridge, "receive");
      const runtime = installHostBfiRuntime({ ...o, nativePath: "/addon.node", loadNative: () => nativeModule });
      await Promise.all([runtime.prewarm!(), runtime.prewarm!()]);
      await flush();
      expect(workers[0]!.posted).toEqual([{
        type: "pageEngine.chat", id: HOST_BFI_PREWARM_ID, runtime: "bfi",
        body: { model: "bonsai-1.7b-q1_0", bfi_prewarm: true, primeGpu: true },
      }]);
      workers[0]!.say({ type: "pageEngine.end", id: HOST_BFI_PREWARM_ID });
      expect(receive).not.toHaveBeenCalled();
      void o.bridge.probe({ fresh: true });
      await flush();
      expect(spawn).toHaveBeenCalledTimes(1);
      expect(workers[0]!.posted).toContainEqual(expect.objectContaining({ type: "pageEngine.probe" }));
      expect(store.download).not.toHaveBeenCalled();
      runtime.dispose();
    });

    it("skips host WASM and uncached Bonsai even if another pack is ready", async () => {
      for (const native of [true, false]) {
        const { spawn } = fakeSpawn();
        const store = fakeStore([native ? "local/bfi/bonsai-4b-q1_0" : BONSAI]);
        const runtime = installHostBfiRuntime({ ...options(store, spawn), nativePath: "/addon.node", loadNative: () => native ? nativeModule : null });
        await runtime.prewarm!();
        expect(spawn).not.toHaveBeenCalled();
        expect(store.download).not.toHaveBeenCalled();
        runtime.dispose();
      }
    });

    it("leaves Auto undecided with two cached models but honors an explicit Bonsai pin", async () => {
      const { spawn } = fakeSpawn();
      const store = fakeStore([BONSAI, "local/bfi/bonsai-4b-q1_0"]);
      const runtime = installHostBfiRuntime({ ...options(store, spawn), nativePath: "/addon.node", loadNative: () => nativeModule });
      await runtime.prewarm!();
      expect(spawn).not.toHaveBeenCalled();
      await runtime.prewarm!(true);
      await flush();
      expect(spawn).toHaveBeenCalledTimes(1);
      runtime.dispose();
    });

    it("gives a real turn priority if it starts while checking the cache", async () => {
      const { spawn, workers } = fakeSpawn();
      const store = fakeStore([BONSAI]);
      const o = options(store, spawn);
      const attach = vi.spyOn(o.bridge, "attach");
      const runtime = installHostBfiRuntime({ ...o, nativePath: "/addon.node", loadNative: () => nativeModule });
      await flush();
      const [port] = attach.mock.calls[0]!;
      const turn = { type: "pageEngine.chat", runtime: "bfi", id: "real", body: { model: "bonsai-4b-q1_0" } } as const;
      store.status = vi.fn(async () => { port.post(turn); return "ready" as const; });
      await runtime.prewarm!();
      await flush();
      expect(workers[0]!.posted).toEqual([turn]);
      runtime.dispose();
    });

    it("does not start a worker if disposed during a cache check", async () => {
      const { spawn } = fakeSpawn();
      const store = fakeStore([BONSAI]);
      const runtime = installHostBfiRuntime({ ...options(store, spawn), nativePath: "/addon.node", loadNative: () => nativeModule });
      store.status = vi.fn(async () => { runtime.dispose(); return "ready" as const; });
      await runtime.prewarm!();
      expect(store.status).toHaveBeenCalledWith(BONSAI);
      expect(spawn).not.toHaveBeenCalled();
    });

    it("hands the worker the addon, PREFERS its port over a webview, and answers the picker from the native record", async () => {
      const { spawn } = fakeSpawn();
      const loadNative = vi.fn(() => nativeModule);
      const o = { ...options(fakeStore([BONSAI]), spawn), nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative };
      const attach = vi.spyOn(o.bridge, "attach");
      const runtime = installHostBfiRuntime(o);
      await flush();
      expect(runtime.native).toBe(true);
      expect(attach).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ runtimes: ["bfi"], preferred: true }));
      expect(await runtime.support()).toBe(NATIVE_SUPPORT);
      void o.bridge.probe({ fresh: true });
      await flush();
      expect(spawn.mock.calls[0]![1]).toMatchObject({ nativePath: "/ext/out/bfi_node.win32-x64.node" });
    });

    it("does not load the addon at install when nothing is cached — only once something asks", async () => {
      const { spawn } = fakeSpawn();
      const loadNative = vi.fn(() => nativeModule);
      const runtime = installHostBfiRuntime({ ...options(fakeStore(), spawn), nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative });
      await flush();
      expect(loadNative).not.toHaveBeenCalled();
      expect(runtime.native).toBe(true);
      expect(runtime.native).toBe(true);
      expect(loadNative).toHaveBeenCalledTimes(1);
    });

    it("claims nothing native when the addon will not load: the wasm worker is not preferred", async () => {
      const { spawn } = fakeSpawn();
      const o = { ...options(fakeStore([BONSAI]), spawn), nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative: vi.fn(() => null) };
      const attach = vi.spyOn(o.bridge, "attach");
      const runtime = installHostBfiRuntime(o);
      await flush();
      expect(runtime.native).toBe(false);
      expect(attach.mock.calls[0]![1]).not.toHaveProperty("preferred");
      void o.bridge.probe({ fresh: true });
      await flush();
      expect(spawn.mock.calls[0]![1]).not.toHaveProperty("nativePath");
    });
  });

  it("regression: an addon that will not load is told once per runtime; no addon says nothing (OWN-G041)", async () => {
    const failure = new Error("wrong build");
    const failing = vi.fn((_addon: string | undefined, onFailure?: (error: unknown) => void) => (onFailure?.(failure), null));
    const start = async (extra: object) => {
      const onNativeFailure = vi.fn();
      const runtime = installHostBfiRuntime({ ...options(fakeStore([BONSAI]), fakeSpawn().spawn), onNativeFailure, ...extra });
      await flush();
      void runtime.native;
      await runtime.support();
      return onNativeFailure;
    };
    expect((await start({ nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative: failing })).mock.calls).toEqual([[failure]]);
    expect(failing).toHaveBeenCalledTimes(1);
    // The real loader: a platform this build ships no addon for is expected.
    expect(await start({ nativePath: null })).not.toHaveBeenCalled();
    expect(await start({})).not.toHaveBeenCalled();
  });

  it("without a listener the native failure still reaches the log", async () => {
    const report = vi.fn();
    const loadNative = (_addon: string | undefined, onFailure?: (error: unknown) => void) => (onFailure?.(new Error("wrong build")), null);
    const runtime = installHostBfiRuntime({ ...options(fakeStore(), fakeSpawn().spawn), nativePath: "/x.node", loadNative, report });
    expect(runtime.native).toBe(false);
    expect(report).toHaveBeenCalledWith(expect.stringContaining("wrong build"));
  });

  it("dispose detaches", async () => {
    const { spawn } = fakeSpawn();
    const o = options(fakeStore([BONSAI]), spawn);
    const runtime = installHostBfiRuntime(o);
    await flush();
    runtime.dispose();
    expect(o.bridge.connected("bfi")).toBe(false);
  });
});
