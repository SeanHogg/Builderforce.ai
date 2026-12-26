/**
 * OWN-G011 — on-prem ticket runs use local models: a bfi-served ref runs on the machine's bfi engine,
 * failing over to the gateway (never for a pin), a tenant model's serve records its `own_model.serve`
 * span, and every other model goes to the gateway unchanged.
 */
import { describe, expect, it, vi } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { MISSING_METRICS_ATTRIBUTE, type OwnModelSpan } from "@builderforce/model-artifact";
import { bfiModelOf, onPremLocalFirstTransport } from "./onPremLocalFirst.js";

const ENDPOINT = { baseUrl: "http://127.0.0.1:11434", token: "t" };

/** A transport answering `content`, recording each request. */
function fakeTransport(content: string, fail?: Error) {
  const requests: ModelRequest[] = [];
  const transport: ModelTransport = {
    complete: vi.fn(async (request: ModelRequest) => {
      requests.push(request);
      if (fail) throw fail;
      return { content, usage: { inputTokens: 10, outputTokens: 50 } };
    }),
  };
  return { transport, requests };
}

/** The workspace the host is linked to, and a row of a model it owns. */
const workspace = () => ({ tenantId: 7 });
const ownedRow = (model: string) => ({ source: { kind: "tenant" as const, artifactId: model.replace("tenant-", ""), files: ["model.gguf"], tenantId: 7 } });

const ask = (model: string | undefined, strict?: boolean): ModelRequest => ({
  messages: [{ role: "user", content: "hi" }],
  ...(model ? { model } : {}),
  ...(strict ? { strict } : {}),
});

describe("bfiModelOf", () => {
  it("names the bare model of a bfi-served ref, and nothing else", () => {
    expect(bfiModelOf("local/bfi-serve/qwen3-4b")).toBe("qwen3-4b");
    expect(bfiModelOf("local/synapse/qwen3-4b")).toBe("qwen3-4b");
    expect(bfiModelOf("local/bfi/tenant-abc")).toBe("tenant-abc");
    expect(bfiModelOf("local/ollama/llama3")).toBeNull();
    expect(bfiModelOf("anthropic/claude")).toBeNull();
    expect(bfiModelOf(undefined)).toBeNull();
  });
});

describe("onPremLocalFirstTransport", () => {
  it("regression: a gateway model goes to the gateway exactly as before", async () => {
    const gateway = fakeTransport("cloud");
    const local = fakeTransport("local");
    const endpoint = vi.fn(async () => ENDPOINT);
    const t = onPremLocalFirstTransport({ gateway: gateway.transport, local: () => local.transport, endpoint, postSpan: vi.fn() });
    expect((await t.complete(ask("anthropic/claude"))).content).toBe("cloud");
    expect(gateway.requests[0]!.model).toBe("anthropic/claude");
    expect(endpoint).not.toHaveBeenCalled();
    expect(local.transport.complete).not.toHaveBeenCalled();
  });

  it("serves a local bfi ref on the machine's engine with the bare model id", async () => {
    const gateway = fakeTransport("cloud");
    const local = fakeTransport("local");
    const localOf = vi.fn(() => local.transport);
    const t = onPremLocalFirstTransport({ gateway: gateway.transport, local: localOf, endpoint: async () => ENDPOINT, postSpan: vi.fn() });
    const answer = await t.complete(ask("local/bfi-serve/qwen3-4b"));
    expect(answer).toMatchObject({ content: "local", model: "local/bfi-serve/qwen3-4b" });
    expect(localOf).toHaveBeenCalledWith(ENDPOINT);
    expect(local.requests[0]!.model).toBe("qwen3-4b");
    expect(gateway.transport.complete).not.toHaveBeenCalled();
  });

  it("fails over to the gateway, model left to its routing, when the local engine fails or is not running", async () => {
    const gateway = fakeTransport("cloud");
    const down = fakeTransport("", new Error("ECONNREFUSED"));
    const t = onPremLocalFirstTransport({ gateway: gateway.transport, local: () => down.transport, endpoint: async () => ENDPOINT, postSpan: vi.fn() });
    expect((await t.complete(ask("local/bfi-serve/qwen3-4b"))).content).toBe("cloud");
    expect(gateway.requests[0]!.model).toBeUndefined();

    const noEngine = onPremLocalFirstTransport({ gateway: gateway.transport, endpoint: async () => null, postSpan: vi.fn() });
    expect((await noEngine.complete(ask("local/bfi-serve/qwen3-4b"))).content).toBe("cloud");
  });

  it("never swaps a pinned local model: a local failure is the turn's failure", async () => {
    const gateway = fakeTransport("cloud");
    const down = fakeTransport("", new Error("ECONNREFUSED"));
    const t = onPremLocalFirstTransport({ gateway: gateway.transport, local: () => down.transport, endpoint: async () => ENDPOINT, postSpan: vi.fn() });
    await expect(t.complete(ask("local/bfi-serve/qwen3-4b", true))).rejects.toThrow("ECONNREFUSED");
    const none = onPremLocalFirstTransport({ gateway: gateway.transport, endpoint: async () => null, postSpan: vi.fn() });
    await expect(none.complete(ask("local/bfi-serve/qwen3-4b", true))).rejects.toThrow(/local_runtime_unreachable/);
    expect(gateway.transport.complete).not.toHaveBeenCalled();
  });

  it("records one own_model.serve span per tenant-model serve, listing what it could not measure", async () => {
    const spans: OwnModelSpan[] = [];
    let now = 1_000;
    const local: ModelTransport = { complete: async () => { now += 500; return { content: "ok", usage: { inputTokens: 10, outputTokens: 50 } }; } };
    const t = onPremLocalFirstTransport({
      gateway: fakeTransport("cloud").transport, local: () => local, endpoint: async () => ENDPOINT,
      postSpan: (span) => spans.push(span), workspace, tenantRow: ownedRow, clock: () => now, spanned: new Set(),
    });
    await t.complete(ask("local/bfi/tenant-abc"));
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({
      kind: "own_model.serve", model: "local/bfi/tenant-abc", durationMs: 500, inputTokens: 10, outputTokens: 50,
      attributes: { engine: "bfi", host: "on-prem", decodeTokensPerSec: 100 },
    });
    expect(String(spans[0]!.attributes[MISSING_METRICS_ATTRIBUTE])).toContain("firstTokenMs");

    await t.complete(ask("local/bfi-serve/qwen3-4b"));
    expect(spans).toHaveLength(1); // a catalog model is not a tenant model
  });

  it("regression: a tenant serve span rides its artifact's journey trace (the row's)", async () => {
    const spans: OwnModelSpan[] = [];
    const trace = "0123456789abcdef".repeat(2);
    const local: ModelTransport = { complete: async () => ({ content: "ok", usage: { inputTokens: 1, outputTokens: 1 } }) };
    const tenantRow = vi.fn((model: string) => (model === "tenant-abc" ? { source: { ...ownedRow(model).source, traceId: trace } } : undefined));
    const t = onPremLocalFirstTransport({
      gateway: fakeTransport("cloud").transport, local: () => local, endpoint: async () => ENDPOINT,
      postSpan: (span) => spans.push(span), workspace, tenantRow, spanned: new Set(),
    });
    await t.complete(ask("local/bfi/tenant-abc"));
    expect(spans.map((s) => s.traceId)).toEqual([trace]);
    expect(tenantRow).toHaveBeenCalledWith("tenant-abc");

    // A row with no trace gets a crypto-random W3C id.
    await onPremLocalFirstTransport({
      gateway: fakeTransport("cloud").transport, local: () => local, endpoint: async () => ENDPOINT,
      postSpan: (span) => spans.push(span), workspace, tenantRow: ownedRow, spanned: new Set(),
    }).complete(ask("local/bfi/tenant-abc"));
    expect(spans[1]!.traceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it("regression: a tenant model's serve span is posted ONCE per model per process, not on every serve", async () => {
    const spans: OwnModelSpan[] = [];
    const local: ModelTransport = { complete: async () => ({ content: "ok", usage: { inputTokens: 1, outputTokens: 1 } }) };
    const t = onPremLocalFirstTransport({
      gateway: fakeTransport("cloud").transport, local: () => local, endpoint: async () => ENDPOINT,
      postSpan: (span) => spans.push(span), workspace, tenantRow: ownedRow, spanned: new Set(),
    });
    for (let i = 0; i < 3; i++) await t.complete(ask("local/bfi/tenant-abc"));
    expect(spans).toHaveLength(1);
    await t.complete(ask("local/bfi/tenant-def"));
    expect(spans).toHaveLength(2);
  });

  it("records a failed tenant serve too, then fails over", async () => {
    const spans: OwnModelSpan[] = [];
    const t = onPremLocalFirstTransport({
      gateway: fakeTransport("cloud").transport, local: () => fakeTransport("", new Error("bad gguf")).transport,
      endpoint: async () => ENDPOINT, postSpan: (span) => spans.push(span), workspace, tenantRow: ownedRow, spanned: new Set(),
    });
    expect((await t.complete(ask("local/bfi/tenant-abc"))).content).toBe("cloud");
    expect(spans[0]).toMatchObject({ kind: "own_model.serve", error: "bad gguf" });
  });
});
