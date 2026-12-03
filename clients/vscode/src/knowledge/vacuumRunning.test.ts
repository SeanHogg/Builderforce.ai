import { describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ vacuumSpace: () => ({ ok: true, fileBytes: 0, freeBytes: 0, neededBytes: 0 }) }));

import { isVacuumRunning, vacuumSettled } from "./vacuumRunning";
import { vacuumInWorker, type VacuumWorkerHandle } from "./vacuumWorker";

const space = { ok: true, fileBytes: 10, freeBytes: 100, neededBytes: 20 };

/** A worker that replies only when the test says so. */
const manualWorker = () => {
  const listeners: Record<string, (v: unknown) => void> = {};
  const handle: VacuumWorkerHandle = {
    postMessage: vi.fn(),
    on: vi.fn((event: string, l: (v: unknown) => void) => { listeners[event] = l; return handle; }),
    terminate: vi.fn(async () => 0),
  };
  return { handle, listeners };
};

describe("vacuumRunning", () => {
  it("regression: a review started while a vacuum runs waits until it settles", async () => {
    const w = manualWorker();
    const vacuum = vacuumInWorker("/wait", { space: () => space, file: "/x/w.js", spawn: () => w.handle });
    expect(isVacuumRunning("/wait")).toBe(true);
    let reviewStarted = false;
    const review = vacuumSettled("/wait").then(() => { reviewStarted = true; });
    await new Promise((r) => setTimeout(r, 5));
    expect(reviewStarted).toBe(false);
    w.listeners.message?.({ type: "done" });
    await vacuum;
    await review;
    expect(reviewStarted).toBe(true);
    expect(isVacuumRunning("/wait")).toBe(false);
  });

  it("regression: the flag clears after a failed vacuum", async () => {
    const w = manualWorker();
    const vacuum = vacuumInWorker("/fail", { space: () => space, file: "/x/w.js", spawn: () => w.handle });
    expect(isVacuumRunning("/fail")).toBe(true);
    w.listeners.message?.({ type: "error", error: "boom" });
    expect(await vacuum).toEqual({ ran: false, reason: "failed", error: "boom" });
    expect(isVacuumRunning("/fail")).toBe(false);
  });

  it("regression: the flag clears when the worker cannot be spawned", async () => {
    const out = await vacuumInWorker("/nospawn", { space: () => space, file: "/x/w.js", spawn: () => { throw new Error("spawn"); } });
    expect(out).toMatchObject({ ran: false, reason: "failed" });
    expect(isVacuumRunning("/nospawn")).toBe(false);
  });

  it("vacuumSettled resolves at once when nothing runs", async () => {
    await expect(vacuumSettled("/none")).resolves.toBeUndefined();
  });
});
