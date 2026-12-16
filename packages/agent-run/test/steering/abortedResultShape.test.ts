/**
 * `interruptedResult` and `stoppedResult` share ONE aborted-answer builder; these pin each one's exact shape and key order (the
 * order a serialized tool result shows the model), so the shared builder cannot change what an aborted command answers with.
 */
import { describe, expect, it } from "vitest";
import { interruptedResult, notStartedResult, stoppedResult } from "../../src/policy/steering/steerInterrupt.js";

describe("interruptedResult", () => {
  it("keeps an object result's fields, then marks it failed, aborted and interrupted", () => {
    const out = interruptedResult({ stdout: "partial", ok: true });
    expect(Object.keys(out)).toEqual(["stdout", "ok", "aborted", "interrupted", "error"]);
    expect(out).toMatchObject({ stdout: "partial", ok: false, aborted: true, interrupted: true });
    expect(typeof out.error).toBe("string");
    expect(out).not.toHaveProperty("stopped");
  });

  it("puts a non-object result under output, and nothing for undefined", () => {
    expect(interruptedResult("text")).toMatchObject({ output: "text", interrupted: true });
    expect(Object.keys(interruptedResult(undefined))).toEqual(["ok", "aborted", "interrupted", "error"]);
    expect(interruptedResult([1, 2])).toMatchObject({ output: [1, 2] });
  });

  it("notStartedResult is the interrupted answer marked skipped", () => {
    expect(notStartedResult()).toEqual({ ...interruptedResult(undefined), skipped: true });
  });
});

describe("stoppedResult", () => {
  it("is the same shape marked stopped, with the Stop's own words", () => {
    const out = stoppedResult({ stdout: "partial" });
    expect(Object.keys(out)).toEqual(["stdout", "ok", "aborted", "stopped", "error"]);
    expect(out).toMatchObject({ stdout: "partial", ok: false, aborted: true, stopped: true });
    expect(out).not.toHaveProperty("interrupted");
    expect(out.error).not.toBe(interruptedResult(undefined).error);
  });

  it("puts a non-object result under output, and nothing for undefined", () => {
    expect(stoppedResult(7)).toMatchObject({ output: 7, stopped: true });
    expect(Object.keys(stoppedResult(undefined))).toEqual(["ok", "aborted", "stopped", "error"]);
  });
});
