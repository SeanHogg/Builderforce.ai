/** The gateway stream reads a call's arguments through THE shared argument rule (`parseToolArgs`); only `raw` is its own. */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssistantMessage, Model, ToolCall } from "../model/types.js";
import { createGatewayStreamFn } from "./stream.js";

const model = { id: "m", provider: "p", api: "openai-completions", baseUrl: "https://gw.test", contextWindow: 16_384, maxTokens: 4_096 } as unknown as Model;
const frame = (delta: Record<string, unknown>, finish?: string): string => `data: ${JSON.stringify({ choices: [{ delta, ...(finish ? { finish_reason: finish } : {}) }] })}\n\n`;
const call = (args: string) => frame({ tool_calls: [{ index: 0, id: "c1", function: { name: "list_files", arguments: args } }] });

async function toolCallOf(...frames: string[]): Promise<ToolCall> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(`${frames.join("")}data: [DONE]\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } })));
  const stream = await createGatewayStreamFn({ baseUrl: "https://gw.test", apiKey: "k" })(model, { systemPrompt: "sys", messages: [{ role: "user", content: "hi", timestamp: 0 }] }, { apiKey: "k" });
  const message: AssistantMessage = await stream.result();
  return message.content.find((b): b is ToolCall => b.type === "toolCall")!;
}

describe("gateway stream tool-call arguments", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("regression: malformed arguments still yield {} (kept raw for the kernel) and the turn completes as a tool use", async () => {
    expect(await toolCallOf(call("{\"cut"), frame({}, "tool_calls"))).toMatchObject({ arguments: {}, rawArguments: "{\"cut" });
    expect(await toolCallOf(call(" null "), frame({}, "tool_calls"))).toEqual({ type: "toolCall", id: "c1", name: "list_files", arguments: {} });
  });
});
