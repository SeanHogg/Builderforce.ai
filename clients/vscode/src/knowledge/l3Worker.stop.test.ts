import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@builderforce/code/graph", () => ({ repoMapPort: { accepts: (p: string) => p.endsWith(".ts") } }));

import { runL3InWorker, type L3WorkerHandle } from "./l3Worker";
import { clearJournal, journalTail } from "./knowledgeJournal";
import type { L3Job } from "./l3WorkerJob";

const job: L3Job = { folderPath: "/ws", rootId: "r" };

/** A worker whose `terminate()` settles when the test says so. */
function slowTerminate() {
  let finish!: () => void;
  const handle: L3WorkerHandle = {
    postMessage: () => {},
    on: () => {},
    terminate: () => new Promise<number>((resolve) => { finish = () => resolve(0); }),
  };
  return { handle, finish: () => finish() };
}

beforeEach(() => clearJournal());

describe("runL3InWorker stop journal", () => {
  // regression: Stop felt slow with nothing to say where the time went; the journal now names the terminate wait and the run time.
  it("regression: a stopped worker journals l3-stop with terminateMs and ranMs", async () => {
    const w = slowTerminate();
    const abort = new AbortController();
    const run = runL3InWorker(job, { signal: abort.signal }, { file: "/out/w.js", spawn: () => w.handle });
    abort.abort();
    expect(await run).toEqual({ extracted: [], snapshot: null });
    expect(journalTail(10).some((l) => l.includes("l3-stop"))).toBe(false); // not before terminate() has settled
    w.finish();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [line] = journalTail(10).filter((l) => l.includes(" l3-stop:"));
    expect(line).toContain("rootId=r");
    expect(line).toMatch(/terminateMs=\d+/);
    expect(line).toMatch(/ranMs=\d+/);
  });

  it("a terminate() that returns nothing journals terminateMs from the same instant", async () => {
    const handle: L3WorkerHandle = { postMessage: () => {}, on: () => {}, terminate: () => undefined };
    const abort = new AbortController();
    const run = runL3InWorker(job, { signal: abort.signal }, { file: "/out/w.js", spawn: () => handle });
    abort.abort();
    await run;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(journalTail(10).some((l) => l.includes(" l3-stop:") && /terminateMs=\d+/.test(l))).toBe(true);
  });

  it("a worker that ends by itself journals no l3-stop", async () => {
    const listeners: Record<string, Array<(v: unknown) => void>> = {};
    const handle: L3WorkerHandle = { postMessage: () => {}, on: (e, l) => { (listeners[e] ??= []).push(l); }, terminate: () => undefined };
    const run = runL3InWorker(job, {}, { file: "/out/w.js", spawn: () => handle });
    for (const l of listeners.message ?? []) l({ type: "done", result: { extracted: [], snapshot: null } });
    await run;
    expect(journalTail(10).some((l) => l.includes(" l3-stop:"))).toBe(false);
  });
});
