import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultModelStoreDir } from "@seanhogg/builderforce-local-inference";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { createHostPageEngineBridge } from "../panels/pageEngineBridge";
import { installHostBfiRuntime, legacyModelDir } from "./runtime";

/**
 * OWN-G006: the host's models live in the ONE machine store `bfi ls` / `bfi serve` read,
 * and the old private folder is migrated into it once, before the first cache read.
 */

const BONSAI = "local/bfi/bonsai-1.7b-q1_0";
const flush = async () => {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const savedEnv = process.env.BFI_MODELS_DIR;
afterEach(() => {
  if (savedEnv === undefined) delete process.env.BFI_MODELS_DIR;
  else process.env.BFI_MODELS_DIR = savedEnv;
});

function cachedStore(): FileModelStore {
  return {
    status: vi.fn(async () => "ready" as const),
    anyReady: vi.fn(async () => true),
    open: vi.fn(),
    download: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
}

function spawnSpy() {
  return vi.fn((_script: string, _data: unknown) => ({ postMessage: vi.fn(), on: vi.fn(), terminate: vi.fn(async () => 0) }) as never);
}

describe("host bfi runtime — the shared model store", () => {
  it("regression: the worker reads the machine store (BFI_MODELS_DIR), not globalStorage/local-models/bfi", async () => {
    process.env.BFI_MODELS_DIR = path.join(os.tmpdir(), "bf-shared-store");
    const spawn = spawnSpy();
    const migrate = vi.fn(async () => undefined);
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/storage", bridge, store: cachedStore(), spawn, migrate });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    const data = spawn.mock.calls[0]![1] as { modelDir: string };
    expect(data.modelDir).toBe(path.join(os.tmpdir(), "bf-shared-store"));
    expect(data.modelDir).not.toContain("local-models");
    expect(migrate).toHaveBeenCalledWith(legacyModelDir("/storage"), data.modelDir);
    expect(legacyModelDir("/storage")).toBe(path.join("/storage", "local-models", "bfi"));
  });

  it("regression: without an override the store is <home>/.builderforce/models", async () => {
    delete process.env.BFI_MODELS_DIR;
    const spawn = spawnSpy();
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/storage", bridge, store: cachedStore(), spawn });
    await flush();
    void bridge.probe({ fresh: true });
    await flush();
    expect((spawn.mock.calls[0]![1] as { modelDir: string }).modelDir).toBe(defaultModelStoreDir({}, os.homedir()));
  });

  it("the cache is read only after the migration settled, and a failed migration is reported", async () => {
    const report = vi.fn();
    const store = cachedStore();
    let release!: () => void;
    const migrate = vi.fn(() => new Promise<void>((_resolve, reject) => { release = () => reject(new Error("EACCES")); }));
    const bridge = createHostPageEngineBridge({ probeTimeoutMs: 20 });
    const runtime = installHostBfiRuntime({ extensionPath: "/ext", storagePath: "/storage", bridge, store, spawn: spawnSpy(), migrate, report, modelStoreDir: "/models" });
    void runtime.refresh();
    await flush();
    expect(store.anyReady).not.toHaveBeenCalled();
    release();
    await flush();
    expect(report).toHaveBeenCalledWith(expect.stringMatching(/model store migration failed: EACCES/));
    expect(store.anyReady).toHaveBeenCalledWith(expect.arrayContaining([BONSAI]));
    expect(bridge.connected("bfi")).toBe(true);
  });
});
