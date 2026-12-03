import { describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ vacuumSpace: () => ({ ok: true, fileBytes: 0, freeBytes: 0, neededBytes: 0 }) }));

import { vacuumInWorker, type VacuumWorkerHandle } from "./vacuumWorker";

const okSpace = { ok: true, fileBytes: 10, freeBytes: 100, neededBytes: 20 };
const lowSpace = { ok: false, fileBytes: 10, freeBytes: 5, neededBytes: 20 };

/** A worker handle that answers `postMessage` with `reply` on its own turn. */
const fakeWorker = (reply: unknown) => {
  const listeners: Record<string, (v: unknown) => void> = {};
  const handle: VacuumWorkerHandle = {
    postMessage: vi.fn(() => { setTimeout(() => listeners.message?.(reply), 0); }),
    on: vi.fn((event: string, l: (v: unknown) => void) => { listeners[event] = l; return handle; }),
    terminate: vi.fn(async () => 0),
  };
  return handle;
};

describe("vacuumInWorker", () => {
  it("regression: a disk with less than the needed room skips the run, spawns nothing, and reports the figures", async () => {
    const spawn = vi.fn();
    const out = await vacuumInWorker("/w", { space: () => lowSpace, file: "/x/w.js", spawn });
    expect(out).toEqual({ ran: false, reason: "low-disk", space: lowSpace });
    expect(spawn).not.toHaveBeenCalled();
  });

  it("regression: VACUUM runs in the spawned worker with the folder path, never on the calling thread", async () => {
    const worker = fakeWorker({ type: "done" });
    const spawn = vi.fn(() => worker);
    const out = await vacuumInWorker("/w", { space: () => okSpace, file: "/x/w.js", spawn });
    expect(out).toEqual({ ran: true });
    expect(spawn).toHaveBeenCalledWith("/x/w.js");
    expect(worker.postMessage).toHaveBeenCalledWith({ folderPath: "/w" });
    expect(worker.terminate).toHaveBeenCalled();
  });

  it("with no worker bundle nothing runs (there is no in-thread fallback)", async () => {
    const spawn = vi.fn();
    expect(await vacuumInWorker("/w", { space: () => okSpace, file: null, spawn })).toEqual({ ran: false, reason: "no-worker" });
    expect(spawn).not.toHaveBeenCalled();
  });

  it("reports a worker's error reply as failed, never a rejection", async () => {
    const out = await vacuumInWorker("/w", { space: () => okSpace, file: "/x/w.js", spawn: () => fakeWorker({ type: "error", error: "busy" }) });
    expect(out).toEqual({ ran: false, reason: "failed", error: "busy" });
  });

  it("reports a failed free-space check as failed", async () => {
    const out = await vacuumInWorker("/w", { space: () => { throw new Error("statfs"); }, file: "/x/w.js" });
    expect(out).toMatchObject({ ran: false, reason: "failed", error: expect.stringContaining("statfs") });
  });
});
