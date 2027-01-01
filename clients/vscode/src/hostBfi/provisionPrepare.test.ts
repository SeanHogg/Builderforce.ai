import { describe, expect, it, vi } from "vitest";
import type { LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { createModelProvisioner, hostModelProvisioner, type ProvisionEvent } from "./provision";

/** "Get this machine ready": the same provisioning as a local-first turn, asked for and awaited. */

const GIB = 1024 ** 3;
const nativeGpu: LocalDeviceSupport = {
  supported: true,
  f16: true,
  maxBufferBytes: 2 * GIB,
  maxStorageBufferBindingSizeBytes: 2 * GIB,
  backends: { cpu: { supported: true, simd: false, threads: 16, kvBudgetBytes: 2 * GIB, maxMemoryBytes: 16 * GIB, deviceMemoryBytes: 32 * GIB } },
};
const noBackend: LocalDeviceSupport = { supported: false, f16: false, maxBufferBytes: 0, backends: { cpu: { supported: false, simd: false, threads: 1 } } };

function deps(cached: string[] = [], support: LocalDeviceSupport = nativeGpu) {
  const events: ProvisionEvent[] = [];
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    available: vi.fn(() => true),
    store: {
      status: vi.fn(async (ref: string) => (cached.includes(ref) ? ("ready" as const) : ("absent" as const))),
      download: vi.fn(async (_ref: string, onProgress?: (fraction: number) => void) => {
        await gate;
        onProgress?.(1);
      }),
    },
    support: vi.fn(async () => support),
    onReady: vi.fn(),
    report: (e: ProvisionEvent) => void events.push(e),
    events,
    release: () => release?.(),
  };
}

describe("ModelProvisioner.prepare", () => {
  it("downloads the model that fits, with the same progress events, and resolves when it is ready", async () => {
    const d = deps();
    const done = createModelProvisioner(d).prepare();
    d.release();
    expect(await done).toBe("downloaded");
    expect(d.events.map((e) => e.kind)).toEqual(["start", "progress", "done"]);
    expect(d.onReady).toHaveBeenCalledTimes(1);
  });

  it("regression: waits for the model the installer ships, and never downloads one beside it", async () => {
    const cached: string[] = [];
    let copied: (() => void) | undefined;
    const d = { ...deps(cached), settled: new Promise<void>((resolve) => { copied = resolve; }) };
    const done = createModelProvisioner(d).prepare();
    cached.push("local/bfi/bonsai-1.7b-q1_0");
    copied?.();
    expect(await done).toBe("cached");
    expect(d.store.download).not.toHaveBeenCalled();
  });

  it("says when a model is already on the machine, without downloading", async () => {
    const d = deps(["local/bfi/bonsai-4b-q1_0"]);
    expect(await createModelProvisioner(d).prepare()).toBe("cached");
    expect(d.store.download).not.toHaveBeenCalled();
  });

  it("says when nothing fits, and when the native engine is absent", async () => {
    expect(await createModelProvisioner(deps([], noBackend)).prepare()).toBe("no-fit");
    const absent = deps();
    absent.available.mockReturnValue(false);
    expect(await createModelProvisioner(absent).prepare()).toBe("unavailable");
  });

  it("joins a download a turn already started instead of starting a second", async () => {
    const d = deps();
    const provisioner = createModelProvisioner(d);
    provisioner.ensure();
    const joined = provisioner.prepare();
    d.release();
    expect(await joined).toBe("downloaded");
    expect(d.store.download).toHaveBeenCalledTimes(1);
  });

  it("regression: runs when asked even after the session's one automatic attempt", async () => {
    const d = deps();
    const provisioner = createModelProvisioner(d);
    d.release();
    provisioner.ensure();
    await provisioner.prepare();
    expect(await provisioner.prepare()).toBe("downloaded");
    expect(d.store.download).toHaveBeenCalledTimes(2);
  });

  it("the host's provisioner answers unavailable when none, or one without prepare, is installed", async () => {
    expect(await hostModelProvisioner.prepare()).toBe("unavailable");
    const uninstall = hostModelProvisioner.install({ ensure: vi.fn() });
    expect(await hostModelProvisioner.prepare()).toBe("unavailable");
    uninstall();
  });
});
