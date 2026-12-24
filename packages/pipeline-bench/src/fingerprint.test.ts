import { describe, expect, it } from "vitest";
import { benchPrompt, benchRun, span, spans } from "./benchRun.test-util.js";
import { acceptanceFailures, answeredBy, canonicalRun, fingerprint, orderedSpans, reportsStopped, stagePath, stopFailures } from "./fingerprint.js";

describe("stagePath", () => {
  it("matches durable and inline ticks only at a complete, successful checkpoint for the same run and step", () => {
    const durable = spans([
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1],
      ["settle", undefined, 1], ["settle", "store_save", 1],
      ["start", undefined, 1], ["compose", undefined, 1], ["kernel", undefined, 1],
    ]).map((m, i) => ({ ...m, runId: "r", step: i < 3 ? 0 : 1 }));
    const inline = stagePath(durable.filter((_, i) => i !== 5 && i !== 6));
    expect(stagePath(durable)).toEqual(inline);
    for (const missing of [0, 1, 4, 5, 6]) {
      expect(stagePath(durable.filter((_, i) => i !== missing))).not.toEqual(inline);
    }
    for (const change of [{ runId: "other" }, { step: 2 }, { status: "failed" as const }]) {
      expect(stagePath(durable.map((m, i) => i === 5 ? { ...m, ...change } : m))).not.toEqual(inline);
    }
  });

  it("orders spans by opening, strips timings and collapses a step repeated per turn", () => {
    const metrics = spans([["start", undefined, 1], ["kernel", "model_request", 1], ["kernel", "model_request", 1], ["dispatch", "guard_check", 1], ["kernel", "model_request", 1]]);
    expect(stagePath([...metrics].reverse())).toEqual(["start", "kernel:model_request", "dispatch:guard_check", "kernel:model_request"]);
  });

  it("counts a span once when both its opening and its close are delivered", () => {
    const closed = span("route", undefined, 2, 10);
    const opening = { ...closed, status: "running" as const, endedAt: undefined, durationMs: undefined };
    expect(orderedSpans([opening, closed])).toHaveLength(1);
  });
});

describe("answeredBy", () => {
  it("names the prefetch gate, the memory answer or the kernel", () => {
    expect(answeredBy({ workflow: spans([["outcome", "answered_prefetch", 1]]) })).toBe("prefetch");
    expect(answeredBy({ workflow: spans([["outcome", "answered_memory", 1]]) })).toBe("memory");
    expect(answeredBy({ workflow: spans([["kernel", "model_request", 1]]) })).toBe("kernel");
  });
});

describe("acceptanceFailures", () => {
  it("accepts a run that used the tools, said the words and stayed within its turns", () => {
    expect(acceptanceFailures(benchPrompt(), benchRun())).toEqual([]);
  });

  it("names each unmet outcome", () => {
    const failures = acceptanceFailures(
      benchPrompt({ accept: { tools: ["write_file"], finalIncludes: ["bye"], verify: "node verify.mjs" }, expect: { answeredBy: "prefetch", maxModelTurns: 1 } }),
      benchRun({ error: "boom" }),
    );
    expect(failures).toHaveLength(6);
  });
});

describe("stopFailures / the stop accept rule", () => {
  const stopPrompt = benchPrompt({ id: "stop-midrun", accept: {}, expect: {}, stop: { afterToolCalls: 1 } });
  const stopped = benchRun({ workflow: spans([["kernel", "model_request", 1], ["finish", "user_stop", 40]]) });

  it("accepts a run stopped cleanly: no request or tool after Stop, reported as stopped", () => {
    expect(acceptanceFailures(stopPrompt, stopped, { aborted: true, toolCallsAtAbort: 1, requestsAfterAbort: 0 })).toEqual([]);
  });

  it("names a Stop that never fired, a request after Stop and an orphan tool execution", () => {
    expect(stopFailures(stopped, { aborted: false, toolCallsAtAbort: 0, requestsAfterAbort: 0 })).toEqual(["the Stop never fired"]);
    expect(stopFailures(stopped, { aborted: true, toolCallsAtAbort: 0, requestsAfterAbort: 2 })).toEqual(["2 model request(s) after Stop", "1 tool execution(s) after Stop"]);
  });

  it("refuses a stopped run that reports an error, or nothing, instead of stopped/cancelled", () => {
    const outcome = { aborted: true, toolCallsAtAbort: 1, requestsAfterAbort: 0 };
    expect(stopFailures(benchRun({ error: "Aborted" }), outcome)).toEqual(["reported an error after Stop: Aborted"]);
    expect(stopFailures(benchRun(), outcome)).toEqual(["did not report stopped/cancelled"]);
  });

  it("reads stopped from the outcome row's cancelled flag or a cancelled span", () => {
    const row = { entryPoint: "bench", steps: 1, toolCalls: 1, toolErrors: 0, compactions: 0, stallRecoveries: 0, escalations: 0, verify: "not-run" as const, terminalStatus: "cancelled", cancelled: true };
    expect(reportsStopped(benchRun({ workflow: [], outcomeRow: row }))).toBe(true);
    expect(reportsStopped(benchRun({ workflow: [{ ...span("kernel", "model_request", 1, 5), status: "cancelled" }] }))).toBe(true);
  });
});

describe("fingerprint", () => {
  it("derives the helpers it can see from the spans and keeps the surface's own", () => {
    const fp = fingerprint(benchPrompt(), benchRun({ helpers: { toolRanker: "relevantTools", advertisedTools: 12 } }));
    expect(fp.helpers).toEqual({ toolRanker: "relevantTools", advertisedTools: 12, deterministicFinish: true });
    expect(fp.toolSequence).toEqual(["list_files"]);
    expect(fp.accepted).toBe(true);
  });

  it("orders the tool sequence by ordinal", () => {
    const fp = fingerprint(benchPrompt({ accept: {} }), benchRun({ toolCalls: [{ ordinal: 1, name: "b" }, { ordinal: 0, name: "a" }] }));
    expect(fp.toolSequence).toEqual(["a", "b"]);
  });
});

describe("canonicalRun / tool names", () => {
  it("regression: reads the surface's own tool names as the canonical ones BEFORE acceptance", () => {
    const run = benchRun({ toolCalls: [{ ordinal: 0, name: "env.fs.list" }] });
    expect(fingerprint(benchPrompt(), run).accepted).toBe(false);
    const fp = fingerprint(benchPrompt(), run, undefined, { list_files: "env.fs.list" });
    expect(fp.accepted).toBe(true);
    expect(fp.toolSequence).toEqual(["list_files"]);
  });

  it("leaves the run as it is with no renamings, and keeps unmapped names", () => {
    const run = benchRun({ toolCalls: [{ ordinal: 0, name: "custom" }] });
    expect(canonicalRun(run, undefined)).toBe(run);
    expect(canonicalRun(run, { list_files: "env.fs.list" }).toolCalls).toEqual([{ ordinal: 0, name: "custom" }]);
  });
});
