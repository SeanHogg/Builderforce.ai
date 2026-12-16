import { describe, expect, it } from "vitest";
import { runAgentLoop } from "./loop.js";
import { openAiChatCodec, type OpenAiAssistantRow, type OpenAiToolRow } from "./openaiCodec.js";
import { createPauseGate } from "./pauseGate.js";
import type { LoopPorts } from "./types.js";

type Row = OpenAiAssistantRow | OpenAiToolRow | { role: "user" | "system"; content: string };

const call = (id: string, name: string) => ({ id, name, arguments: "{}" });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A two-call turn, then a closing answer; records every model turn and every dispatch in order. */
function recorder() {
  const log: string[] = [];
  let turn = 0;
  const ports: LoopPorts<Row> = {
    async complete() {
      log.push(`turn${turn}`);
      return turn++ === 0 ? { content: "", toolCalls: [call("c1", "read_file"), call("c2", "exec")] } : { content: "done", toolCalls: [] };
    },
    async dispatch(c) {
      log.push(c.name);
      return { data: { ok: true } };
    },
  };
  return { log, ports };
}

describe("runAgentLoop — a pause holds the run at a step boundary (AE-G103)", () => {
  it("regression: a paused run makes no model turn until resumed, then continues from exactly there", async () => {
    const gate = createPauseGate();
    gate.pause();
    const { log, ports } = recorder();
    const run = runAgentLoop({ messages: [{ role: "user", content: "go" }], codec: openAiChatCodec<Row>(), ports, budget: { stepCap: 5 }, pause: gate });

    await tick();
    expect(log).toEqual([]);
    gate.resume();
    const r = await run;

    expect(r.finished).toBe(true);
    expect(log).toEqual(["turn0", "read_file", "exec", "turn1"]);
  });

  it("regression: a pause pressed during a tool call holds the NEXT dispatch, never the call in flight", async () => {
    const gate = createPauseGate();
    const log: string[] = [];
    let turn = 0;
    const ports: LoopPorts<Row> = {
      async complete() {
        log.push(`turn${turn}`);
        return turn++ === 0 ? { content: "", toolCalls: [call("c1", "read_file")] } : { content: "done", toolCalls: [] };
      },
      async dispatch(c) {
        gate.pause();
        log.push(c.name);
        return { data: { ok: true } };
      },
    };
    const run = runAgentLoop({ messages: [{ role: "user", content: "go" }], codec: openAiChatCodec<Row>(), ports, budget: { stepCap: 5 }, pause: gate });

    await tick();
    expect(log).toEqual(["turn0", "read_file"]);
    gate.resume();
    await run;
    expect(log).toEqual(["turn0", "read_file", "turn1"]);
  });

  it("regression: Stop while paused ends the run as a cancel without a Resume, and every held call gets its stopped row", async () => {
    const gate = createPauseGate();
    const ac = new AbortController();
    const { log, ports } = recorder();
    const dispatchOnce = ports.dispatch;
    ports.dispatch = async (c, ctx) => {
      // pause after the first call finishes: the second is held at its dispatch boundary
      gate.pause();
      return dispatchOnce(c, ctx);
    };
    const messages: Row[] = [{ role: "user", content: "go" }];
    const run = runAgentLoop({ messages, codec: openAiChatCodec<Row>(), ports, signal: ac.signal, budget: { stepCap: 5 }, pause: gate });

    await tick();
    expect(log).toEqual(["turn0", "read_file"]);
    ac.abort();
    const r = await run;

    expect(r.cancelled).toBe(true);
    expect(log).toEqual(["turn0", "read_file"]);
    const rows = messages.filter((m): m is OpenAiToolRow => m.role === "tool");
    expect(rows.map((m) => m.tool_call_id)).toEqual(["c1", "c2"]);
    expect(JSON.parse(String(rows[1]!.content))).toMatchObject({ ok: false, aborted: true });
  });

  it("without a gate the run is unchanged", async () => {
    const { log, ports } = recorder();
    const r = await runAgentLoop({ messages: [{ role: "user", content: "go" }], codec: openAiChatCodec<Row>(), ports, budget: { stepCap: 5 } });
    expect(r.finished).toBe(true);
    expect(log).toEqual(["turn0", "read_file", "exec", "turn1"]);
  });
});
