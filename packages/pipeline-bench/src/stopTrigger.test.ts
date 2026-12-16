import { describe, expect, it } from "vitest";
import type { ModelRequest } from "@builderforce/agent-run";
import { createBenchModel } from "./cassette.js";
import { memoryCassetteStore, type CassetteEntry } from "./cassetteStore.js";
import { stopTrigger } from "./stopTrigger.js";

const toolTurn = (turn: string, lane = "main"): CassetteEntry => ({
  promptId: "stop-midrun", lane, turn, requestHashes: {},
  response: { text: "", toolCalls: [{ id: `c${turn}`, name: "read_file", arguments: "{}" }], finishReason: "tool_calls" },
});
const model = () => createBenchModel({ mode: "replay", promptId: "stop-midrun", surface: "cloud", store: memoryCassetteStore([...["0", "1", "2"].map((t) => toolTurn(t)), toolTurn("0", "summary"), toolTurn("0", "child:0")]) });
const ask: ModelRequest = { messages: [{ role: "user", content: "go" }] };

describe("stopTrigger", () => {
  it("regression: aborts at the first model request after N tool calls, and refuses every request after the abort", async () => {
    const controller = new AbortController();
    const trigger = stopTrigger(model(), { afterToolCalls: 1 }, controller);
    const transport = trigger.model.decorateTransport();
    await transport.complete(ask);
    expect(controller.signal.aborted).toBe(false);
    await expect(transport.complete(ask)).rejects.toThrow(/Abort/);
    expect(controller.signal.aborted).toBe(true);
    expect(trigger.outcome()).toEqual({ aborted: true, toolCallsAtAbort: 1, requestsAfterAbort: 0 });
    await expect(transport.complete(ask)).rejects.toThrow(/Abort/);
    expect(trigger.outcome().requestsAfterAbort).toBe(1);
    expect(trigger.model.requests()).toHaveLength(1);
  });

  it("aborts after N answered model turns on the Brain stream path too", async () => {
    const controller = new AbortController();
    const trigger = stopTrigger(model(), { afterModelTurns: 2 }, controller);
    const stream = trigger.model.decorateStream();
    await stream({});
    await stream({});
    await expect(stream({})).rejects.toThrow(/Abort/);
    expect(trigger.outcome()).toMatchObject({ aborted: true, toolCallsAtAbort: 2 });
  });

  it("regression: a prompt without stop is never aborted and gets its model back untouched", async () => {
    const controller = new AbortController();
    const inner = model();
    const trigger = stopTrigger(inner, undefined, controller);
    expect(trigger.model).toBe(inner);
    const transport = trigger.model.decorateTransport();
    for (let i = 0; i < 3; i += 1) await transport.complete(ask);
    expect(controller.signal.aborted).toBe(false);
    expect(trigger.outcome().aborted).toBe(false);
  });

  it("regression: a compaction summary is counted, and refused after Stop", async () => {
    const controller = new AbortController();
    const trigger = stopTrigger(model(), { afterModelTurns: 1 }, controller);
    const transport = trigger.model.decorateTransport();
    await transport.summarize!(ask);
    await expect(transport.complete(ask)).rejects.toThrow(/Abort/);
    await expect(transport.summarize!(ask)).rejects.toThrow(/Abort/);
    expect(trigger.outcome()).toMatchObject({ aborted: true, requestsAfterAbort: 1 });
  });

  it("regression: a child lane shares the run's Stop", async () => {
    const controller = new AbortController();
    const trigger = stopTrigger(model(), { afterToolCalls: 1 }, controller);
    const child = trigger.model.forLane("child:0");
    expect(child.lane).toBe("child:0");
    await child.decorateTransport().complete(ask);
    await expect(trigger.model.decorateTransport().complete(ask)).rejects.toThrow(/Abort/);
    expect(trigger.outcome()).toMatchObject({ aborted: true, toolCallsAtAbort: 1 });
  });
});
