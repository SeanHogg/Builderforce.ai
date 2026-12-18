import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NotebookKernelReply } from "@builderforce/creation-canvas-contract";
import { NOTEBOOK_CELL_TIMEOUT_MS } from "@builderforce/creation-canvas-contract";
import {
  loadNotebookProgram, MAX_CONCURRENT_CELLS, NOTEBOOK_THREAD_GRACE_MS,
  parseNotebookRequest, runHostNotebookCell, type HostNotebookSeams, type NotebookThread, type NotebookThreadOptions,
} from "./hostNotebookKernel";
import { MAX_NOTEBOOK_FRAME_CHARS, MAX_NOTEBOOK_FRAME_ROWS, MAX_NOTEBOOK_SOURCE_CHARS } from "./notebookLimits";

const PROGRAM_FILE = resolve(__dirname, "../../../../frontend/public/workers/notebook-worker.js");
const files = { threadFile: "/ext/out/notebookKernelThread.js", wasmFile: "/ext/out/quickjs-notebook.wasm", program: "/* program */" };
const labels = { stopped: "stopped", noReply: "no reply", busy: "busy", tooLarge: "too large" };
const frame = { columns: ["x"], rows: [{ x: 1 }] };
const cell = (timeoutMs = 100) => ({ source: "1", frameJson: JSON.stringify(frame), timeoutMs });

/** A thread that answers only when the test says so, recording how it was started and stopped. */
class FakeThread implements NotebookThread {
  terminated = 0;
  private readonly listeners = new Map<string, (value: never) => void>();
  constructor(readonly file: string, readonly options: NotebookThreadOptions) {}
  on(event: string, listener: (value: never) => void): this {
    this.listeners.set(event, listener);
    return this;
  }
  emit(event: "message" | "messageerror" | "error" | "exit", value: unknown): void {
    (this.listeners.get(event) as ((v: unknown) => void) | undefined)?.(value);
  }
  terminate(): void {
    this.terminated += 1;
  }
}

function fakeSpawn(): { seams: HostNotebookSeams; threads: FakeThread[] } {
  const threads: FakeThread[] = [];
  return { threads, seams: { spawn: (file, options) => { const t = new FakeThread(file, options); threads.push(t); return t; } } };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("host notebook kernel threads (UX-G019)", () => {
  it("regression: each cell starts the thread bundle with an empty env, no execArgv and a heap limit", async () => {
    const { seams, threads } = fakeSpawn();
    const pending = runHostNotebookCell(files, cell(), labels, seams);
    const [thread] = threads;
    expect(thread.file).toBe(files.threadFile);
    expect(thread.options.env).toEqual({});
    expect(thread.options.execArgv).toEqual([]);
    expect(thread.options.resourceLimits?.maxOldGenerationSizeMb).toBeGreaterThan(0);
    expect(thread.options.workerData).toMatchObject({ wasmFile: files.wasmFile, program: files.program, source: "1", frameJson: JSON.stringify(frame), timeoutMs: 100, failedLabel: "no reply", tooLargeLabel: "too large" });
    thread.emit("message", { ok: true, result: 1, runtimeMs: 2 } satisfies NotebookKernelReply);
    await expect(pending).resolves.toEqual({ ok: true, result: 1, runtimeMs: 2 });
    expect(thread.terminated).toBe(1);
  });

  it("regression: a thread that never answers is terminated at the budget plus the grace and reports timedOut", async () => {
    vi.useFakeTimers();
    const { seams, threads } = fakeSpawn();
    const pending = runHostNotebookCell(files, cell(100), labels, seams);
    await vi.advanceTimersByTimeAsync(100 + NOTEBOOK_THREAD_GRACE_MS);
    await expect(pending).resolves.toEqual({ ok: false, timedOut: true, runtimeMs: 100 });
    expect(threads[0].terminated).toBe(1);
  });

  it("regression: a thread that exits early answers the stopped label; a thread error never echoes a non-Error", async () => {
    const { seams, threads } = fakeSpawn();
    const exited = runHostNotebookCell(files, cell(), labels, seams);
    threads[0].emit("exit", 1);
    await expect(exited).resolves.toEqual({ ok: false, error: "stopped", runtimeMs: 0 });
    const errored = runHostNotebookCell(files, cell(), labels, seams);
    threads[1].emit("error", { get message() { throw new Error("must not be read"); } });
    await expect(errored).resolves.toEqual({ ok: false, error: "no reply", runtimeMs: 0 });
  });

  it("regression: a reply that cannot be deserialized (messageerror) answers the no-reply label at once and terminates", async () => {
    const { seams, threads } = fakeSpawn();
    const pending = runHostNotebookCell(files, cell(), labels, seams);
    threads[0].emit("messageerror", new Error("could not deserialize"));
    await expect(pending).resolves.toEqual({ ok: false, error: "no reply", runtimeMs: 0 });
    expect(threads[0].terminated).toBe(1);
  });

  it(`regression: at most ${MAX_CONCURRENT_CELLS} cells run at once; one more is refused with the busy label`, async () => {
    const { seams, threads } = fakeSpawn();
    const running = Array.from({ length: MAX_CONCURRENT_CELLS }, () => runHostNotebookCell(files, cell(), labels, seams));
    await expect(runHostNotebookCell(files, cell(), labels, seams)).resolves.toEqual({ ok: false, error: "busy", runtimeMs: 0 });
    expect(threads).toHaveLength(MAX_CONCURRENT_CELLS);
    for (const thread of threads) thread.emit("message", { ok: true, result: 0, runtimeMs: 0 });
    await Promise.all(running);
    // The slots are released: the next cell starts a thread.
    const next = runHostNotebookCell(files, cell(), labels, seams);
    expect(threads).toHaveLength(MAX_CONCURRENT_CELLS + 1);
    threads[MAX_CONCURRENT_CELLS].emit("message", { ok: true, result: 1, runtimeMs: 0 });
    await expect(next).resolves.toMatchObject({ ok: true });
  });

  it("regression: a thread that cannot start answers an error and releases its slot", async () => {
    for (let i = 0; i <= MAX_CONCURRENT_CELLS; i += 1) {
      await expect(runHostNotebookCell(files, cell(), labels, { spawn: () => { throw new Error("no threads"); } }))
        .resolves.toEqual({ ok: false, error: "no threads", runtimeMs: 0 });
    }
  });
});

describe("parseNotebookRequest", () => {
  it("regression: refuses a source over 64 KB and a frame over the size cap", () => {
    expect(parseNotebookRequest({ source: "x".repeat(MAX_NOTEBOOK_SOURCE_CHARS), frame })).not.toBeNull();
    expect(parseNotebookRequest({ source: "x".repeat(MAX_NOTEBOOK_SOURCE_CHARS + 1), frame })).toBeNull();
    const big = { columns: ["s"], rows: [{ s: "y".repeat(MAX_NOTEBOOK_FRAME_CHARS) }] };
    expect(parseNotebookRequest({ source: "1", frame: big })).toBeNull();
  });

  it("regression: refuses a frame over the row pre-cap before serializing it", () => {
    const stringify = vi.spyOn(JSON, "stringify");
    try {
      expect(parseNotebookRequest({ source: "1", frame: { columns: ["x"], rows: Array.from({ length: MAX_NOTEBOOK_FRAME_ROWS + 1 }, () => 0) } })).toBeNull();
      expect(stringify).not.toHaveBeenCalled();
    } finally {
      stringify.mockRestore();
    }
  });

  it("validates the shape, serializes the frame and caps the budget at the canvas's own", () => {
    expect(parseNotebookRequest({ source: 1, frame })).toBeNull();
    expect(parseNotebookRequest({ source: "1", frame: { columns: [] } })).toBeNull();
    expect(parseNotebookRequest({ source: "1", frame })).toEqual({ source: "1", frameJson: JSON.stringify(frame), timeoutMs: NOTEBOOK_CELL_TIMEOUT_MS });
    expect(parseNotebookRequest({ source: "1", frame, timeoutMs: 10 * NOTEBOOK_CELL_TIMEOUT_MS })?.timeoutMs).toBe(NOTEBOOK_CELL_TIMEOUT_MS);
    expect(parseNotebookRequest({ source: "1", frame, timeoutMs: 250 })?.timeoutMs).toBe(250);
  });

  it("loadNotebookProgram reads the program once and throws when it is missing", () => {
    expect(loadNotebookProgram(PROGRAM_FILE)).toContain("self.onmessage");
    expect(() => loadNotebookProgram(resolve(__dirname, "missing-notebook-worker.js"))).toThrow();
  });
});
