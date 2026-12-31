import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { localCatalogModel } from "@seanhogg/builderforce-local-inference";
import { createHostPageEngineBridge } from "../panels/pageEngineBridge";
import { createModelFileServer } from "./modelFileServer";
import { installHostBfiRuntime, type HostBfiRuntimeOptions } from "./runtime";

/** What the host adds for mixture-of-experts models: their memory to the worker, and paging to a native engine's record. */
const REF = "local/bfi/bonsai-1.7b-q1_0";
const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const store = (): FileModelStore => ({
  status: vi.fn(async () => "ready" as const),
  anyReady: vi.fn(async () => true),
  open: vi.fn(async () => ({ stream: new ReadableStream<Uint8Array>(), bytes: 6, path: "/models/a.gguf" })),
  download: vi.fn(),
  remove: vi.fn(),
});
const cpu = { supported: true, simd: false, threads: 16, architectures: ["qwen3", "qwen3moe"] };
const native = {
  BfiEngine: { create: vi.fn(), support: vi.fn(async () => ({ supported: false, f16: false, maxBufferBytes: 0, backends: { cpu } })), contextFor: vi.fn(() => 0) },
};

function install(extra: Partial<HostBfiRuntimeOptions> = {}) {
  const spawn = vi.fn((_script: string, _data: unknown) => ({ postMessage: vi.fn(), on: vi.fn(), terminate: vi.fn(async () => 0) }) as never);
  const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
  const runtime = installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/storage", bridge, store: store(), spawn, ...extra });
  return { runtime, bridge, spawn };
}

describe("installHostBfiRuntime — mixture-of-experts models", () => {
  it("regression: hands the worker the experts' memory when the host sets one, and else leaves it to the engine", async () => {
    for (const [extra, expected] of [[{ expertMemory: () => "24GiB" }, "24GiB"], [{}, undefined]] as const) {
      const { bridge, spawn } = install(extra);
      await flush();
      void bridge.probe({ fresh: true });
      await flush();
      expect((spawn.mock.calls[0]![1] as { expertMemory?: string }).expertMemory).toBe(expected);
    }
  });

  it("regression: only a native engine's record says it reads experts from disk", async () => {
    const withAddon = install({ nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative: () => native }).runtime;
    expect((await withAddon.support()).backends?.cpu?.pagesExperts).toBe(true);
    const wasm = install({ nativePath: null }).runtime;
    expect((await wasm.support()).backends?.cpu).not.toHaveProperty("pagesExperts");
  });

  it("regression: the record has what the engine reads of a downloaded model, and none from an addon without that read", async () => {
    // Any file will do: the engine is a fake, and only the file's stamp is read.
    const file = fileURLToPath(import.meta.url);
    const moe = { ...localCatalogModel(REF)!, ref: "local/bfi/tenant-moe" };
    const row = { ...moe, requires: { ...moe.requires, architecture: "qwen3moe" } };
    const sizes = { architecture: "qwen3moe", totalBytes: 40, memoryBytes: 50, tokenBytes: 4, minBudgetBytes: 8, stepBytes: 2, contextTokens: 21_000 };
    const options = (engine: object) => ({
      nativePath: "/ext/out/bfi_node.win32-x64.node",
      loadNative: () => ({ BfiEngine: { ...native.BfiEngine, ...engine } }),
      store: { ...store(), fileOf: async (ref: string) => (ref === row.ref ? file : undefined) },
      tenantRows: () => [row],
    });
    const expertSizes = vi.fn(async () => sizes);
    const { runtime } = install(options({ expertSizes }));
    expect((await runtime.support()).backends?.cpu?.expertSizes).toEqual({ [row.ref]: sizes });
    await runtime.support();
    expect(expertSizes).toHaveBeenCalledTimes(1);
    expect(expertSizes).toHaveBeenCalledWith(file, { kvDtype: "q8_0" });
    expect((await install(options({})).runtime.support()).backends?.cpu).toMatchObject({ pagesExperts: true, expertSizes: {} });
    // A listing being read: its rows and files, not the published ones.
    const listed = { ...row, ref: "local/bfi/tenant-new" };
    const snapshot = { rows: [listed], manifestOf: () => undefined };
    const fileOf = vi.fn(async (ref: string) => (ref === listed.ref ? file : undefined));
    const { runtime: reading } = install({ ...options({ expertSizes }), store: { ...store(), fileOf } });
    expect((await reading.support(snapshot)).backends?.cpu?.expertSizes).toEqual({ [listed.ref]: sizes });
    expect(fileOf).toHaveBeenCalledWith(listed.ref, snapshot);
  });

  it("regression: the record has the experts' memory of the running worker, and else the setting as it is now", async () => {
    let setting = "24GiB";
    const { runtime, bridge, spawn } = install({ nativePath: "/ext/out/bfi_node.win32-x64.node", loadNative: () => native, expertMemory: () => setting });
    const recorded = async () => (await runtime.support()).backends?.cpu?.expertMemory;
    await flush();
    expect(await recorded()).toBe("24GiB");
    setting = "all";
    expect(await recorded()).toBe("all");
    void bridge.probe({ fresh: true });
    await flush();
    expect(spawn).toHaveBeenCalledTimes(1);
    setting = "auto";
    expect(await recorded()).toBe("all");
  });
});

describe("the model file server", () => {
  it("regression: never tells the webview the file's path", async () => {
    const respond = vi.fn();
    createModelFileServer(store(), () => undefined).handle({ type: "modelFile.open", id: "1", ref: REF }, { respond, post: vi.fn() });
    await flush();
    expect(respond).toHaveBeenCalledWith("1", true, expect.objectContaining({ bytes: 6 }));
    expect(JSON.stringify(respond.mock.calls)).not.toContain("a.gguf");
  });
});
