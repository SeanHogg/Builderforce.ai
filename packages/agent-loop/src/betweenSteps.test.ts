/** The `betweenSteps` hook: asked once at each boundary this call crosses, before the pause hold, with the next step's index. */
import { describe, expect, it } from "vitest";
import { runAgentLoop } from "./loop.js";
import { openAiChatCodec, type OpenAiAssistantRow, type OpenAiToolRow } from "./openaiCodec.js";
import { createPauseGate } from "./pauseGate.js";
import type { LoopHooks, LoopPorts, LoopTurn } from "./types.js";

type Row = OpenAiAssistantRow | OpenAiToolRow | { role: "user"; content: string };

const calls = (id: string, content = ""): LoopTurn => ({ content, toolCalls: [{ id, name: "read_file", arguments: "{}" }] });

function drive(turns: LoopTurn[], hooks: LoopHooks<Row>, over: { maxSteps?: number; startStep?: number; pause?: ReturnType<typeof createPauseGate> } = {}) {
  let n = 0;
  const ports: LoopPorts<Row> = { complete: async () => turns[n++]!, dispatch: async () => ({ data: { ok: true } }) };
  const { pause, ...budget } = over;
  return runAgentLoop<Row>({ messages: [{ role: "user", content: "go" }], codec: openAiChatCodec<Row>(), ports, hooks, budget, ...(pause ? { pause } : {}) });
}

describe("betweenSteps", () => {
  it("runs once per boundary with the next step's index, never before the first step nor after the last", async () => {
    const seen: number[] = [];
    const turns = () => [calls("a"), calls("b"), { content: "done", toolCalls: [] }];
    await drive(turns(), { betweenSteps: (ctx) => void seen.push(ctx.step) }, { startStep: 4 });
    expect(seen).toEqual([5, 6]);

    seen.length = 0;
    const yielded = await drive(turns(), { betweenSteps: (ctx) => void seen.push(ctx.step) }, { maxSteps: 1 });
    expect(yielded).toMatchObject({ finished: false, step: 1 });
    expect(seen).toEqual([]);
  });

  it("runs before a paused run is held", async () => {
    const pause = createPauseGate();
    const log: string[] = [];
    pause.subscribe((paused) => log.push(paused ? "paused" : "resumed"));
    const run = drive([calls("a"), { content: "done", toolCalls: [] }], {
      afterToolCalls: () => void pause.pause(),
      betweenSteps: () => { log.push("boundary"); queueMicrotask(() => pause.resume()); },
    }, { pause });
    expect((await run).finished).toBe(true);
    expect(log).toEqual(["paused", "boundary", "resumed"]);
  });

  it("replaces the output only when it says so", async () => {
    const turns = () => [calls("a", "Looking."), { content: "", toolCalls: [] }];
    expect((await drive(turns(), { betweenSteps: () => undefined })).output).toBe("Looking.");
    expect((await drive(turns(), { betweenSteps: () => ({ output: "" }) })).output).toBe("");
  });
});
