import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrainTraceEvent } from "@seanhogg/builderforce-brain-embedded";
import { bindHostLogSink, hostLog } from "./hostLog";
import { createLlmFailureLogger } from "../models/llmFailureLog";

/** A failed `llm.complete` step, as a 429 leaves it on the run's trace. */
function failedCompletion(): BrainTraceEvent {
  return { label: "llm.complete", isError: true, result: "ChatCompletionError: 429 Too Many Requests", args: {} } as unknown as BrainTraceEvent;
}

afterEach(() => vi.restoreAllMocks());

describe("hostLog without an editor (DEFER-G032)", () => {
  it("regression: a failed model call is logged once on console.warn, with no vscode import error, when no editor sink is bound", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const logFailures = createLlmFailureLogger(hostLog);

    expect(() => logFailures([failedCompletion()])).not.toThrow();
    // A lazy import that fails would land after the microtasks; let them run.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]).toEqual(["[llm] default failed: ChatCompletionError: 429 Too Many Requests"]);
  });

  it("writes to the bound editor sink, and falls back to console.warn once it is unbound", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const lines: string[] = [];
    const unbind = bindHostLogSink((line) => lines.push(line));

    hostLog("to the channel");
    unbind();
    hostLog("to the console");

    expect(lines).toEqual(["to the channel"]);
    expect(warn.mock.calls).toEqual([["to the console"]]);
  });

  it("a sink that throws still gets the line out on console.warn instead of throwing", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken = new Error("channel disposed");
    const unbind = bindHostLogSink(() => { throw broken; });
    try {
      expect(() => hostLog("kept")).not.toThrow();
    } finally {
      unbind();
    }
    expect(warn.mock.calls).toEqual([["kept", broken]]);
  });
});
