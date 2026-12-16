import { describe, expect, it } from "vitest";
import { beginWorkflowStage, CONFORMANCE_ANSWER, CONFORMANCE_TOOL, type RunEvent } from "@builderforce/agent-run";
import { benchRecorder, runBenchDriver } from "./driverKit.js";
import { benchFixtureRoot, benchWorkdir } from "./benchWorkdir.js";
import { scriptedBenchModel } from "./scriptedBenchModel.js";
import type { BenchPrompt } from "./contract.js";

const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files, then say hello.", fixture: "no-such-fixture", surfaces: "all", accept: {}, expect: {} };

describe("the drivers' shared recorder", () => {
  it("counts transport turns per role and usage, and hands each completion through untouched", async () => {
    let clock = 0;
    const recorder = benchRecorder("test", PROMPT, () => (clock += 5));
    const transport = recorder.transport({ complete: async () => ({ content: "hi", usage: { inputTokens: 7, outputTokens: 3, cacheReadTokens: 2 } }) });
    expect(await transport.complete({ messages: [], role: "plan" })).toEqual({ content: "hi", usage: { inputTokens: 7, outputTokens: 3, cacheReadTokens: 2 } });
    await transport.complete({ messages: [] });
    const run = recorder.finish({ outcomeText: "hi" });
    expect(run.modelTurns).toEqual({ plan: 1, chat: 1 });
    expect(run.usage).toEqual({ inputTokens: 14, outputTokens: 6, cacheReadTokens: 4 });
    expect(run.firstTokenMs).toBeGreaterThan(0);
  });

  it("counts Brain stream turns by the role they ask as and keeps the surface's text handler", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const seen: string[] = [];
    const stream = recorder.stream(scriptedBenchModel().decorateStream() as unknown as (o: never, h?: never) => Promise<unknown>);
    await (stream as unknown as (o: unknown, h: unknown) => Promise<unknown>)({ role: "code" }, { onTextDelta: (t: string) => seen.push(t) });
    await (stream as unknown as (o: unknown, h: unknown) => Promise<unknown>)({}, { onTextDelta: (t: string) => seen.push(t) });
    expect(recorder.finish({ outcomeText: "" }).modelTurns).toEqual({ code: 1, chat: 1 });
    expect(seen).toEqual([CONFORMANCE_ANSWER]);
  });

  it("reads the tool sequence from the run's events while the surface's sink keeps every event; a governance refusal's own result marks its call blocked, a failed call is not", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const kept: RunEvent[] = [];
    const sink = recorder.events({ emit: (event) => { kept.push(event); } });
    await sink.emit({ kind: "tool.dispatched", step: 1, tool: CONFORMANCE_TOOL, ok: true });
    await sink.emit({ kind: "tool.dispatched", step: 2, tool: "write_file", ok: false, result: { ok: false, error: "disk full" } });
    await sink.emit({ kind: "policy.blocked", step: 3, tool: "run_command", gateId: "g1", reason: "no" });
    await sink.emit({ kind: "tool.dispatched", step: 3, tool: "run_command", ok: false, result: { ok: false, gate: "g1", error: "Blocked by governance policy: no." } });
    recorder.tool("read_file");
    expect(kept).toHaveLength(4);
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: CONFORMANCE_TOOL },
      { ordinal: 1, name: "write_file" },
      { ordinal: 2, name: "run_command", blocked: true },
      { ordinal: 3, name: "read_file" },
    ]);
  });

  it("returns the spans its reader was told, and a failure as the run's error", () => {
    const recorder = benchRecorder("test", PROMPT);
    beginWorkflowStage(recorder.reader, { runId: "r", entryPoint: "test", step: 0 }, "surface")("completed");
    const run = recorder.finish({ outcomeText: "", error: new Error("boom") });
    expect(run.workflow).toEqual([expect.objectContaining({ stage: "surface", status: "completed" })]);
    expect(run.error).toBe("boom");
  });

  it("roots a fixture under the suite's fixtures", () => {
    expect(benchFixtureRoot(PROMPT).endsWith("suite/fixtures/no-such-fixture/")).toBe(true);
  });
});

const EDIT_PROMPT: BenchPrompt = { id: "single-edit", prompt: "Fix greet.", fixture: "edit", surfaces: "all", accept: { verify: "node verify.mjs" }, expect: {} };

describe("the bench workdir", () => {
  it("regression: a missing fixture is an error, never an empty workspace", async () => {
    await expect(benchWorkdir(PROMPT)).rejects.toThrow(/no-such-fixture/);
  });

  it("copies the fixture, so an edit never reaches the suite's own files, and removes the copy", async () => {
    const { readFile, writeFile, stat } = await import("node:fs/promises");
    const workdir = await benchWorkdir(EDIT_PROMPT);
    expect(workdir.root).not.toContain("suite");
    await writeFile(`${workdir.root}/greet.mjs`, "export const changed = true;\n");
    expect(await readFile(`${benchFixtureRoot(EDIT_PROMPT)}greet.mjs`, "utf8")).not.toContain("changed");
    await workdir.dispose();
    await expect(stat(workdir.root)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("allows only the prompt's verify command", async () => {
    const workdir = await benchWorkdir(EDIT_PROMPT);
    try {
      expect(workdir.allows("node", ["verify.mjs"])).toBe(true);
      expect(workdir.allows("node  verify.mjs")).toBe(true);
      expect(workdir.allows("node", ["greet.mjs"])).toBe(false);
      expect(workdir.allows("rm", ["-rf", "."])).toBe(false);
    } finally {
      await workdir.dispose();
    }
  });

  it("allows no command for a prompt without a verify, and verifies nothing", async () => {
    const workdir = await benchWorkdir({ ...EDIT_PROMPT, accept: {} });
    try {
      expect(workdir.allows("node", ["verify.mjs"])).toBe(false);
      expect(await workdir.verify()).toBeUndefined();
    } finally {
      await workdir.dispose();
    }
  });
});

describe("runBenchDriver", () => {
  it("runs the drive, reads its spans after the run, and releases it", async () => {
    const order: string[] = [];
    const run = await runBenchDriver("test", PROMPT, new AbortController().signal, ({ recorder }) => ({
      run: async () => { order.push("run"); return { outcomeText: "done" }; },
      stop: () => order.push("stop"),
      readSpans: () => { order.push("spans"); beginWorkflowStage(recorder.reader, { entryPoint: "test", step: 0 }, "surface")("completed"); },
      dispose: () => { order.push("dispose"); },
    }));
    expect(order).toEqual(["run", "spans", "dispose"]);
    expect(run.outcomeText).toBe("done");
    expect(run.workflow).toHaveLength(1);
    expect(run.verified).toBeUndefined();
  });

  it("presses the surface's Stop when the bench aborts, and at once when it already has", async () => {
    const controller = new AbortController();
    let stops = 0;
    await runBenchDriver("test", PROMPT, controller.signal, () => ({
      run: async () => { controller.abort(); return { outcomeText: "" }; },
      stop: () => { stops += 1; },
    }));
    expect(stops).toBe(1);
    await runBenchDriver("test", PROMPT, controller.signal, () => ({ run: async () => ({ outcomeText: "" }), stop: () => { stops += 1; } }));
    expect(stops).toBe(2);
  });

  it("reports a thrown run as the run's error and still reads its spans", async () => {
    let read = false;
    const run = await runBenchDriver("test", PROMPT, new AbortController().signal, () => ({
      run: async () => { throw new Error("boom"); },
      stop: () => undefined,
      readSpans: () => { read = true; },
    }));
    expect(run.error).toBe("boom");
    expect(read).toBe(true);
  });

  it("regression: a failed span read-back is reported beside the run's own error, never dropped", async () => {
    const run = await runBenchDriver("test", PROMPT, new AbortController().signal, () => ({
      run: async () => ({ outcomeText: "", error: "the run failed" }),
      stop: () => undefined,
      readSpans: () => { throw new Error("no rows"); },
    }));
    expect(run.error).toBe("the run failed (and its spans could not be read back: no rows)");
    const clean = await runBenchDriver("test", PROMPT, new AbortController().signal, () => ({
      run: async () => ({ outcomeText: "ok" }),
      stop: () => undefined,
      readSpans: () => { throw new Error("no rows"); },
    }));
    expect(clean.error).toBe("no rows");
  });

  it("prepares off the clock and hands the drive the prepared value and the workdir", async () => {
    let clock = 0;
    let prepared: string | undefined;
    let root: string | undefined;
    const run = await runBenchDriver("test", EDIT_PROMPT, new AbortController().signal, (kit) => {
      prepared = kit.prepared;
      root = kit.workdir?.root;
      return { run: async () => { clock += 10; return { outcomeText: "" }; }, stop: () => undefined };
    }, { prepare: async () => { clock += 1000; return "db"; }, workdir: true, now: () => clock });
    expect(prepared).toBe("db");
    expect(root).toBeDefined();
    expect(run.endToEndMs).toBe(10);
    expect(typeof run.verified).toBe("boolean");
    const { stat } = await import("node:fs/promises");
    await expect(stat(root!)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
