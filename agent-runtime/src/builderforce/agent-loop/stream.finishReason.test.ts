import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssistantMessage, Model, ToolCall } from "../model/types.js";
import { createGatewayStreamFn } from "./stream.js";

const model = { id: "m", provider: "p", api: "openai-completions", baseUrl: "https://gw.test", contextWindow: 16_384, maxTokens: 4_096 } as unknown as Model;

const frame = (delta: Record<string, unknown>, finish?: string): string => `data: ${JSON.stringify({ choices: [{ delta, ...(finish ? { finish_reason: finish } : {}) }] })}\n\n`;
const call = (args: string) => frame({ tool_calls: [{ index: 0, id: "c1", function: { name: "write_file", arguments: args } }] });

async function turn(...frames: string[]): Promise<AssistantMessage> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(`${frames.join("")}data: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } })));
  const stream = await createGatewayStreamFn({ baseUrl: "https://gw.test", apiKey: "k" })(model, { systemPrompt: "sys", messages: [{ role: "user", content: "hi", timestamp: 0 }] }, { apiKey: "k" });
  return stream.result();
}

describe("the cut-off reading uses the shared finish-reason classifier", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("regression: every vendor spelling of the output ceiling is a length stop, not only `length`", async () => {
    for (const finish of ["max_tokens", "MAX_TOKENS"]) {
      const message = await turn(call('{"path": "a.ts", "content": "const x'), frame({}, finish));
      expect(message.stopReason).toBe("length");
      expect(message.content.find((b): b is ToolCall => b.type === "toolCall")?.rawArguments).toBe('{"path": "a.ts", "content": "const x');
    }
  });

  it("a natural stop is still a stop", async () => {
    expect((await turn(frame({ content: "done" }), frame({}, "stop"))).stopReason).toBe("stop");
  });
});
