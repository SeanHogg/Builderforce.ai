import { describe, expect, it, vi } from "vitest";
import { tenantCatalogRows, type LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { bindHostLogSink } from "../host/hostLog";
import { createModelProvisioner, hostModelProvisioner, type ProvisionEvent } from "./provision";

/**
 * A NAMED model downloaded before its first decode (a tenant model a route or the picker chose
 * while it was only `downloadable`): the provisioner's ONE download step — the same store
 * transfer and progress events — awaited, independent of Hybrid's once-per-session auto pick.
 */
const TENANT = tenantCatalogRows([{ id: "art1", format: "gguf", label: "Support bot", files: [{ path: "model.gguf", bytes: 2_048 }] }])[0]!;
const support: LocalDeviceSupport = { supported: true, f16: true, maxBufferBytes: 2 ** 31 };

function deps(cached: string[] = []) {
  const events: ProvisionEvent[] = [];
  let release: (() => void) | undefined;
  const store = {
    status: vi.fn(async (ref: string) => (cached.includes(ref) ? ("ready" as const) : ("absent" as const))),
    download: vi.fn(async (_ref: string, onProgress?: (fraction: number) => void) => {
      onProgress?.(0.5);
      await new Promise<void>((resolve) => (release = resolve));
      onProgress?.(1);
    }),
  };
  const onReady = vi.fn(async () => undefined);
  return {
    events,
    store,
    onReady,
    release: () => release?.(),
    provisioner: createModelProvisioner({
      available: () => true,
      store,
      support: async () => support,
      onReady,
      report: (event) => events.push(event),
      rowOf: (ref) => (ref === TENANT.ref ? TENANT : undefined),
    }),
  };
}

describe("ensureModel", () => {
  it("regression: a downloadable tenant model is downloaded with progress, then the host re-reads, then done", async () => {
    const d = deps();
    const pending = d.provisioner.ensureModel(TENANT.ref);
    await vi.waitFor(() => expect(d.store.download).toHaveBeenCalledWith(TENANT.ref, expect.any(Function), expect.any(AbortSignal)));
    d.release();
    expect(await pending).toBe("downloaded");
    expect(d.onReady).toHaveBeenCalledTimes(1);
    expect(d.events.map((e) => e.kind)).toEqual(["start", "progress", "progress", "done"]);
    expect(d.events.at(-1)).toMatchObject({ kind: "done", onDemand: true });
  });

  it("concurrent asks for one model share ONE download", async () => {
    const d = deps();
    const a = d.provisioner.ensureModel(TENANT.ref);
    const b = d.provisioner.ensureModel(TENANT.ref);
    await vi.waitFor(() => expect(d.store.download).toHaveBeenCalled());
    d.release();
    expect(await Promise.all([a, b])).toEqual(["downloaded", "downloaded"]);
    expect(d.store.download).toHaveBeenCalledTimes(1);
  });

  it("a model already here is cached, with no download and no notification", async () => {
    const d = deps([TENANT.ref]);
    expect(await d.provisioner.ensureModel(TENANT.ref)).toBe("cached");
    expect(d.store.download).not.toHaveBeenCalled();
    expect(d.events).toEqual([]);
  });

  it("a ref this host does not know is no-fit", async () => {
    expect(await deps().provisioner.ensureModel("local/bfi/tenant-nope")).toBe("no-fit");
  });

  it("a failed download reports failed and is not ready", async () => {
    const d = deps();
    d.store.download.mockRejectedValueOnce(new Error("offline"));
    expect(await d.provisioner.ensureModel(TENANT.ref)).toBe("failed");
    expect(d.onReady).not.toHaveBeenCalled();
    expect(d.events.at(-1)).toMatchObject({ kind: "failed", error: "offline" });
  });

  it("regression: a re-read that rejects after the file landed never fails the download", async () => {
    const lines: string[] = [];
    const unbind = bindHostLogSink((line) => lines.push(line));
    try {
      const d = deps();
      d.onReady.mockRejectedValueOnce(new Error("refresh broke"));
      const pending = d.provisioner.ensureModel(TENANT.ref);
      await vi.waitFor(() => expect(d.store.download).toHaveBeenCalled());
      d.release();
      expect(await pending).toBe("downloaded");
      expect(d.events.at(-1)).toMatchObject({ kind: "done" });
    } finally {
      unbind();
    }
    expect(lines).toEqual([expect.stringContaining(`${TENANT.ref} downloaded failed: refresh broke`)]);
  });

  it("with no provisioner installed the host answers unavailable", async () => {
    expect(await hostModelProvisioner.ensureModel(TENANT.ref)).toBe("unavailable");
  });
});
