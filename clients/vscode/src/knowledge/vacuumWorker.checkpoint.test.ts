/**
 * The host's knowledge connection never checkpoints inside a COMMIT (Release run 50183571650: a 264 ms `exec` under `applyTaken`).
 * The write-ahead log's PASSIVE checkpoint runs in the knowledge-file worker, the same bundle and spawn path `VACUUM` uses. The
 * worker's message names its job; an unrecognized one never runs `VACUUM`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/agent-tools/node-knowledge-store", () => ({ vacuumSpace: () => ({ ok: true, fileBytes: 0, freeBytes: 0, neededBytes: 0 }) }));

import { runKnowledgeFileJob } from "./knowledgeFileJob";
import { checkpointInWorker } from "./vacuumWorker";
import { fakeWorker } from "./vacuumWorker.test-util";
import { isVacuumRunning } from "./vacuumRunning";

describe("checkpointInWorker", () => {
  it("regression: the PASSIVE checkpoint runs in the spawned worker as a checkpoint job, never on the calling thread", async () => {
    const worker = fakeWorker({ type: "done" });
    const spawn = vi.fn(() => worker);
    const run = checkpointInWorker("/w", { file: "/x/w.js", spawn });
    expect(isVacuumRunning("/w")).toBe(false); // a checkpoint holds no write lock: reviews are not held behind it
    expect(await run).toEqual({ ran: true });
    expect(spawn).toHaveBeenCalledWith("/x/w.js");
    expect(worker.postMessage).toHaveBeenCalledWith({ folderPath: "/w", job: "checkpoint" });
    expect(worker.terminate).toHaveBeenCalled();
  });

  it("with no worker bundle it answers no-worker and spawns nothing", async () => {
    const spawn = vi.fn();
    expect(await checkpointInWorker("/w", { file: null, spawn })).toEqual({ ran: false, reason: "no-worker" });
    expect(spawn).not.toHaveBeenCalled();
  });

  it("reports a worker's error reply as failed, never a rejection", async () => {
    const out = await checkpointInWorker("/w", { file: "/x/w.js", spawn: () => fakeWorker({ type: "error", error: "locked" }) });
    expect(out).toEqual({ ran: false, reason: "failed", error: "locked" });
  });

  it("a worker that exits names its job in the failure", async () => {
    const listeners: Record<string, (v: unknown) => void> = {};
    const worker = { ...fakeWorker(undefined), postMessage: vi.fn(() => { setTimeout(() => listeners.exit?.(1), 0); }) };
    worker.on = vi.fn((event: string, l: (v: unknown) => void) => { listeners[event] = l; return worker; });
    const out = await checkpointInWorker("/w", { file: "/x/w.js", spawn: () => worker });
    expect(out).toEqual({ ran: false, reason: "failed", error: "knowledge checkpoint worker exited (1)" });
  });
});

describe("runKnowledgeFileJob (the worker's dispatch)", () => {
  const seams = () => ({ vacuum: vi.fn(), checkpoint: vi.fn() });

  it("runs the job the message names", () => {
    const run = seams();
    runKnowledgeFileJob({ folderPath: "/w", job: "checkpoint" }, run);
    runKnowledgeFileJob({ folderPath: "/v", job: "vacuum" }, run);
    expect(run.checkpoint).toHaveBeenCalledWith("/w");
    expect(run.vacuum).toHaveBeenCalledWith("/v");
  });

  it("regression: a message without a known job fails and never runs VACUUM", () => {
    const run = seams();
    expect(() => runKnowledgeFileJob({ folderPath: "/w" }, run)).toThrow(/unknown knowledge file job/);
    expect(() => runKnowledgeFileJob({ folderPath: "/w", job: "drop" }, run)).toThrow(/unknown knowledge file job/);
    expect(() => runKnowledgeFileJob({ job: "vacuum" }, run)).toThrow(/folder path/);
    expect(() => runKnowledgeFileJob(undefined, run)).toThrow(/folder path/);
    expect(run.vacuum).not.toHaveBeenCalled();
    expect(run.checkpoint).not.toHaveBeenCalled();
  });
});
