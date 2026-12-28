import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { scanInWorker } from "./deltaWorkerHost";

const calls = vi.hoisted(() => ({ post: vi.fn(), stop: vi.fn() }));
vi.mock("node:fs", async original => ({
  ...await original<typeof import("node:fs")>(), existsSync: () => true,
}));
vi.mock("node:worker_threads", async original => {
  const { EventEmitter: Emitter } = await import("node:events");
  return {
    ...await original<typeof import("node:worker_threads")>(),
    Worker: class extends Emitter {
      postMessage(value: unknown) { calls.post(this, value); }
      terminate = calls.stop;
    },
  };
});

it("regression: a prepared scan runs in the packaged worker and reassembles bounded results", async () => {
  const job = { texts: new Map([["a.ts", "x"]]), scope: "repo" as const };
  const result = scanInWorker(job);
  expect(calls.post).toHaveBeenCalledWith(expect.any(EventEmitter), job);
  const worker = calls.post.mock.calls[0]![0] as EventEmitter;
  worker.emit("message", { type: "part", key: "syntaxErrors", items: ["a.ts"] });
  worker.emit("message", { type: "scan", report: { findings: [], total: 0, syntaxErrors: [] } });
  await expect(result).resolves.toEqual({ findings: [], total: 0, syntaxErrors: ["a.ts"] });
  expect(calls.stop).toHaveBeenCalledTimes(1);
});

it("regression: stopping a scan terminates its worker", async () => {
  calls.stop.mockClear();
  const ctl = new AbortController();
  const result = scanInWorker({ texts: new Map(), scope: "product" }, ctl.signal);
  ctl.abort();
  await expect(result).rejects.toThrow("run_delta_aborted");
  expect(calls.stop).toHaveBeenCalledTimes(1);
});
