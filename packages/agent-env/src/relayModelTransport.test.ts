/**
 * The relay transport: a kernel request becomes a chat-completions body (rows, tools, the role — no model unless pinned),
 * and the answer comes back as a completion with its tool calls and a priced usage; an unknown price stays unpriced.
 */
import { describe, expect, it } from "vitest";
import { priceBookFromPrices } from "@builderforce/model-catalog";
import { usdToMillicents } from "@builderforce/spend-contract";
import { bundledTieredPrices, createRelayModelTransport, gatewayCostMc, toWireBody, usageOf } from "./relayModelTransport.js";

const book = priceBookFromPrices([["acme/model", { input: 0.000001, output: 0.000002 }]]);

describe("createRelayModelTransport", () => {
  it("sends the transcript, tools and role, and reads tool calls and a priced usage back", async () => {
    const sent: Record<string, unknown>[] = [];
    const transport = createRelayModelTransport({
      book,
      complete: async (body) => {
        sent.push(body);
        return {
          model: "acme/model",
          choices: [{ finish_reason: "tool_calls", message: { content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "bus_publish", arguments: '{"event":"a.b"}' } }] } }],
          usage: { prompt_tokens: 1000, completion_tokens: 500 },
        };
      },
    });
    const completion = await transport.complete({
      role: "supervisor",
      messages: [
        { role: "system", content: "brief" },
        { role: "user", content: "task" },
        { role: "assistant", content: "", toolCalls: [{ id: "c0", name: "knowledge_search", arguments: "" }] },
        { role: "tool", toolCallId: "c0", content: "{}" },
      ],
      tools: [{ type: "function", function: { name: "bus_publish", description: "d", parameters: { type: "object", properties: {} } } }],
    });
    expect(sent[0]).toMatchObject({
      role: "supervisor",
      stream: false,
      messages: [
        { role: "system", content: "brief" },
        { role: "user", content: "task" },
        { role: "assistant", content: "", tool_calls: [{ id: "c0", type: "function", function: { name: "knowledge_search", arguments: "{}" } }] },
        { role: "tool", tool_call_id: "c0", content: "{}" },
      ],
    });
    expect(sent[0]).not.toHaveProperty("model");
    expect(completion).toEqual({
      content: "",
      model: "acme/model",
      toolCalls: [{ id: "c1", name: "bus_publish", arguments: '{"event":"a.b"}' }],
      usage: { inputTokens: 1000, outputTokens: 500, pricedMc: 200 },
    });
  });

  it("leaves a turn of an unknown model unpriced, marks a cut-off answer, and refuses an answer without a choice", async () => {
    const unknown = createRelayModelTransport({ book, complete: async () => ({ model: "other/model", choices: [{ finish_reason: "length", message: { content: "partial" } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) });
    expect(await unknown.complete({ messages: [] })).toEqual({ content: "partial", model: "other/model", interrupted: "truncated", usage: { inputTokens: 10, outputTokens: 5 } });
    const empty = createRelayModelTransport({ book, complete: async () => ({ choices: [] }) });
    await expect(empty.complete({ messages: [] })).rejects.toThrow(/without a choice/);
  });

  it("regression: an answer claiming `local` is not free: it stays unpriced (the relay is the cloud gateway, no local marker exists)", () => {
    const usage = usageOf({ model: "other/model", local: true, usage: { prompt_tokens: 10, completion_tokens: 5, local: true } }, book);
    expect(usage).toEqual({ inputTokens: 10, outputTokens: 5 });
    expect(usage).not.toHaveProperty("local");
    expect(usage).not.toHaveProperty("pricedMc");
  });

  it("names a model only when the policy pinned one", () => {
    expect(toWireBody({ messages: [], model: "acme/model", toolChoice: "required" })).toEqual({ messages: [], model: "acme/model", stream: false });
  });
});

describe("createRelayModelTransport: maxOutput", () => {
  it("regression: maxOutput is the catalog's output ceiling (unknown model: undefined), and the request still sends no max_tokens because of it", async () => {
    const sent: Record<string, unknown>[] = [];
    const transport = createRelayModelTransport({
      book,
      complete: async (body) => {
        sent.push(body);
        return { model: "acme/model", choices: [{ finish_reason: "stop", message: { content: "ok" } }] };
      },
    });
    expect(transport.maxOutput?.("claude-sonnet-5-5")).toBe(128_000);
    expect(transport.maxOutput?.("claude-haiku-4-5-20251001")).toBe(64_000);
    expect(transport.maxOutput?.("acme/model")).toBeUndefined();
    await transport.complete({ messages: [{ role: "user", content: "hi" }], model: "claude-sonnet-5-5" });
    expect(sent[0]).not.toHaveProperty("max_tokens");
  });
});

describe("bundledTieredPrices", () => {
  it("regression: the bundled lookup carries a model's long-context tiers, which the book's flat price does not", () => {
    const price = bundledTieredPrices().tieredPriceOf("anthropic/claude-sonnet-4.5");
    expect(price?.input).toBeGreaterThan(0);
    expect(price?.priceTiers?.[0]?.aboveInputTokens).toBe(200_000);
  });

  it("an unknown model is unpriced, never free", () => {
    expect(bundledTieredPrices().tieredPriceOf("nobody/no-such-model")).toBeUndefined();
  });
});

describe("gatewayCostMc", () => {
  it("reads the OpenRouter-style usage.cost (USD) as millicents, and nothing else", () => {
    expect(gatewayCostMc({ cost: 0.5 })).toBe(50_000);
    expect(gatewayCostMc({ cost: 0 })).toBe(0);
    expect(gatewayCostMc({})).toBeUndefined();
    expect(gatewayCostMc({ cost: "0.5" })).toBeUndefined();
    expect(gatewayCostMc({ cost: -1 })).toBeUndefined();
    expect(gatewayCostMc({ cost: Number.NaN })).toBeUndefined();
  });
});

describe("usageOf: a gateway-reported cost", () => {
  it("regression: an unknown-price model with a gateway cost is priced at that cost, not left unpriced", () => {
    const usage = usageOf({ model: "nobody/no-such-model", usage: { prompt_tokens: 1000, completion_tokens: 500, cost: 0.0123 } }, book);
    expect(usage).toMatchObject({ inputTokens: 1000, outputTokens: 500, pricedMc: usdToMillicents(0.0123) });
  });

  it("regression: with both a gateway cost and a book price, the dearer is charged (a BYOK cost can be only the router's fee)", () => {
    const usage = { prompt_tokens: 1000, completion_tokens: 500 };
    const bookMc = usageOf({ model: "acme/model", usage }, book)!.pricedMc!;
    expect(usageOf({ model: "acme/model", usage: { ...usage, cost: 0.5 } }, book)?.pricedMc).toBe(Math.max(50_000, bookMc));
    // A gateway cost below the book price (a fee-only BYOK figure) does not undercount the turn.
    expect(usageOf({ model: "acme/model", usage: { ...usage, cost: 0 } }, book)?.pricedMc).toBe(bookMc);
  });

  it("an unknown-price model with no gateway cost stays unpriced", () => {
    expect(usageOf({ model: "nobody/no-such-model", usage: { prompt_tokens: 10, completion_tokens: 5 } }, book)).not.toHaveProperty("pricedMc");
  });
});
