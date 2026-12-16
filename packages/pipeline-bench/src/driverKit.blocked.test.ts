/**
 * The driver kit's ONE recording rule (pipeline-bench §4): a call is blocked from its own result only, never by its tool name or
 * a mark another call left; the run's event stream is the recording point, each run on its lane; the dispatcher fallback
 * applies the same rule.
 */
import { describe, expect, it } from "vitest";
import type { RunEvent } from "@builderforce/agent-run";
import { BENCH_LANES, type BenchPrompt } from "./contract.js";
import { benchRecorder } from "./driverKit.js";
import { benchRefusal, isBenchRefusal, isBlockedResult } from "./driverKitResults.js";

const PROMPT: BenchPrompt = { id: "read-only", prompt: "List the files, then say hello.", fixture: "basic", surfaces: "all", accept: {}, expect: {} };
const GATE_REFUSAL = { ok: false, gate: "secrets", error: "Blocked by governance policy: secrets." };

const dispatched = (tool: string, callId: string, result?: unknown): RunEvent => ({ kind: "tool.dispatched", step: 1, tool, ok: true, callId, ...(result !== undefined ? { result } : {}) });

describe("isBenchRefusal / isBlockedResult", () => {
  it("regression: a bench refusal is read from the call's own result, in every shape a surface answers with", () => {
    const refusal = benchRefusal("node greet.mjs");
    expect(isBenchRefusal(refusal)).toBe(true);
    expect(isBenchRefusal({ ok: false, code: "refused", error: refusal })).toBe(true);
    expect(isBenchRefusal({ ok: false, action: "push", error: `could not fetch from the remote: ${refusal}` })).toBe(true);
    expect(isBenchRefusal({ exitCode: 126, output: `${refusal}\n`, truncated: false })).toBe(true);
    expect(isBenchRefusal(JSON.stringify({ ok: false, error: refusal }))).toBe(true);
    expect(isBenchRefusal({ ok: true, content: refusal })).toBe(false);
    expect(isBenchRefusal(`a file that quotes: ${refusal}`)).toBe(false);
    expect(isBenchRefusal(undefined)).toBe(false);
  });

  it("regression: a gate or Shield refusal is blocked; a call that ran and failed, or timed out, is not", () => {
    expect(isBlockedResult(GATE_REFUSAL)).toBe(true);
    expect(isBlockedResult({ ok: false, refusal: { code: "shield-denied", tool: "env.fs.read", detail: "no" }, error: "no" })).toBe(true);
    expect(isBlockedResult({ ok: false, refusal: { code: "tool-not-allowed", tool: "env.run", detail: "no" }, error: "no" })).toBe(true);
    expect(isBlockedResult({ ok: false, refusal: { code: "timeout", tool: "env.run", detail: "slow" }, error: "slow" })).toBe(false);
    expect(isBlockedResult({ ok: false, error: "disk full" })).toBe(false);
    expect(isBlockedResult({ ok: true, gate: "g" })).toBe(false);
    expect(isBlockedResult("files")).toBe(false);
  });
});

describe("the event stream as the recording point", () => {
  it("regression: of two same-name parallel calls, only the gate-blocked second is blocked, though the gate spoke before either dispatched", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const sink = recorder.events(undefined);
    // A read-only batch: the gate refuses the second call in `beforeDispatch` before any dispatch, then both dispatch in model order.
    await sink.emit({ kind: "policy.blocked", step: 1, tool: "read_file", gateId: "secrets", reason: "secrets" });
    await sink.emit(dispatched("read_file", "a", { content: "export {}" }));
    await sink.emit(dispatched("read_file", "b", GATE_REFUSAL));
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "read_file" },
      { ordinal: 1, name: "read_file", blocked: true },
    ]);
  });

  it("regression: a refusal one run's call received never marks another run's call of the same tool; each run's calls carry its lane", async () => {
    const recorder = benchRecorder("test", PROMPT);
    const owner = recorder.events(undefined);
    const child = recorder.events(undefined, BENCH_LANES.child(0));
    await child.emit(dispatched("run_command", "c1", { ok: false, code: "refused", error: benchRefusal("node greet.mjs") }));
    await owner.emit(dispatched("spawn_agent", "s1", { ok: true, output: "done" }));
    await owner.emit(dispatched("run_command", "m1", { ok: true, stdout: "ok", exitCode: 0 }));
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "run_command", lane: BENCH_LANES.child(0), blocked: true },
      { ordinal: 1, name: "spawn_agent" },
      { ordinal: 2, name: "run_command" },
    ]);
  });

  it("regression: a meta tool call is recorded alike by every event-stream surface, as one more call, not blocked", async () => {
    const meta = dispatched("tool_search", "t1", { ok: true, loaded: ["read_file"] });
    const onPrem = benchRecorder("on-prem", PROMPT);
    const workforce = benchRecorder("workforce", PROMPT);
    await onPrem.events({ emit: () => undefined }).emit(meta);
    await workforce.events({ emit: () => undefined, workflow: () => undefined }).emit(meta);
    const recorded = onPrem.finish({ outcomeText: "" }).toolCalls;
    expect(recorded).toEqual([{ ordinal: 0, name: "tool_search" }]);
    expect(workforce.finish({ outcomeText: "" }).toolCalls).toEqual(recorded);
  });
});

describe("the dispatcher fallback (wrapTool)", () => {
  it("regression: a call is recorded when it is made and blocked by the same rule as the event stream, from its own result", async () => {
    const recorder = benchRecorder("test", PROMPT);
    let release!: () => void;
    const slow = recorder.wrapTool("run_command", () => new Promise<string>((resolve) => { release = () => resolve(JSON.stringify({ ok: false, error: benchRefusal("rm -rf .") })); }));
    const fast = recorder.wrapTool("run_command", async () => "ran");
    expect(await fast).toBe("ran");
    release();
    expect(await slow).toContain("only the prompt's verify command");
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "run_command", blocked: true },
      { ordinal: 1, name: "run_command" },
    ]);
  });

  it("regression: a synchronous call stays synchronous, a throwing call is recorded unblocked and rethrown, and a lane is kept", () => {
    const recorder = benchRecorder("test", PROMPT);
    expect(recorder.wrapTool("canvas_add_node", () => GATE_REFUSAL)).toBe(GATE_REFUSAL);
    expect(() => recorder.wrapTool("list_files", () => { throw new Error("gone"); }, BENCH_LANES.child(1))).toThrow("gone");
    expect(recorder.finish({ outcomeText: "" }).toolCalls).toEqual([
      { ordinal: 0, name: "canvas_add_node", blocked: true },
      { ordinal: 1, name: "list_files", lane: BENCH_LANES.child(1) },
    ]);
  });
});
