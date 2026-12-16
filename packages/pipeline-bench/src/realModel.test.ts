import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import type { GatewayTransportOptions } from "@builderforce/agent-run/gateway-transport";
import { EDITOR_GATEWAY_BASE } from "@builderforce/device-auth";
import { BENCH_GATEWAY_SURFACE, realModelTransport, requestOfStream, runMessageOf, streamOverTransport } from "./realModel.js";

const capture = () => {
  const seen: GatewayTransportOptions[] = [];
  const make = (options: GatewayTransportOptions): ModelTransport => { seen.push(options); return { complete: async () => ({ content: "" }) }; };
  return { seen, make };
};

describe("realModelTransport", () => {
  it("builds the ONE gateway transport from BF_EDITOR_KEY, defaulting the base to the platform gateway", () => {
    const { seen, make } = capture();
    realModelTransport({ BF_EDITOR_KEY: " bfk_secret " }, make);
    expect(seen[0]).toEqual({ baseUrl: `${EDITOR_GATEWAY_BASE}/llm`, apiKey: "bfk_secret", surface: BENCH_GATEWAY_SURFACE });
  });

  it("takes BF_BASE_URL when set", () => {
    const { seen, make } = capture();
    realModelTransport({ BF_EDITOR_KEY: "k", BF_BASE_URL: "http://localhost:8787/gateway/" }, make);
    expect(seen[0]!.baseUrl).toBe("http://localhost:8787/gateway/llm");
  });

  it("regression: the transport base is the gateway's /llm route, so calls reach /llm/v1/chat/completions", () => {
    const { seen, make } = capture();
    realModelTransport({ BF_EDITOR_KEY: "k" }, make);
    realModelTransport({ BF_EDITOR_KEY: "k", BF_BASE_URL: "https://api.example.test/" }, make);
    expect(seen.map((options) => options.baseUrl)).toEqual([`${EDITOR_GATEWAY_BASE}/llm`, "https://api.example.test/llm"]);
  });

  it("regression: a missing key throws naming the variable, and nothing is built", () => {
    const { seen, make } = capture();
    expect(() => realModelTransport({ BF_BASE_URL: "http://x" }, make)).toThrow(/BF_EDITOR_KEY/);
    expect(seen).toHaveLength(0);
  });
});

describe("streamOverTransport", () => {
  it("speaks the Brain request (OpenAI rows) to the transport and answers in the Brain result shape", async () => {
    const asked: ModelRequest[] = [];
    const transport: ModelTransport = {
      complete: async (request) => {
        asked.push(request);
        return { content: "hi", toolCalls: [{ id: "c1", name: "list_files", arguments: "{}" }], model: "m", usage: { inputTokens: 3, outputTokens: 1 } };
      },
    };
    const deltas: string[] = [];
    let done: string | null | undefined;
    const result = await streamOverTransport(transport)(
      { model: "m", modelStrict: true, messages: [{ role: "user", content: "go" }], role: "chat" } as never,
      { onTextDelta: (d) => deltas.push(d), onDone: (r) => { done = r; } },
    );
    expect(asked[0]).toEqual({ messages: [{ role: "user", content: "go" }], model: "m", strict: true, role: "chat" });
    expect(deltas).toEqual(["hi"]);
    expect(done).toBe("tool_calls");
    expect(result).toEqual({ text: "hi", toolCalls: [{ id: "c1", name: "list_files", args: "{}" }], finishReason: "tool_calls", resolvedModel: "m", usage: { prompt: 3, completion: 1, cacheRead: undefined } });
  });
});

describe("runMessageOf", () => {
  it("reads assistant tool calls, tool rows and multi-part content", () => {
    expect(runMessageOf({ role: "assistant", content: null, tool_calls: [{ id: "a", type: "function", function: { name: "read_file", arguments: "{}" } }] }))
      .toEqual({ role: "assistant", content: "", toolCalls: [{ id: "a", name: "read_file", arguments: "{}" }] });
    expect(runMessageOf({ role: "tool", tool_call_id: "a", content: "ok" })).toEqual({ role: "tool", content: "ok", toolCallId: "a" });
    expect(runMessageOf({ role: "user", content: [{ type: "text", text: "a" }, { type: "image_url" }, { type: "text", text: "b" }] })).toEqual({ role: "user", content: "ab" });
  });

  it("requestOfStream leaves out what the Brain request did not set", () => {
    expect(requestOfStream({})).toEqual({ messages: [] });
  });
});
