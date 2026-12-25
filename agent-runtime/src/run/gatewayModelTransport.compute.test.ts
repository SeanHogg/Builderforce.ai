/**
 * regression: the on-prem bfi leg speaks the gateway's wire (`gatewayModelTransport`), so an engine's `usage.compute` is read
 * there by the ONE parser and handed to the kernel as `ModelCompletion.compute`. An answer without it (the gateway's own) carries none.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { gatewayModelTransport } from "@builderforce/agent-run/gateway-transport";

const answer = (usage: unknown) => new Response(JSON.stringify({ model: "m", choices: [{ message: { content: "hi" } }], usage }), { status: 200 });
const base = { baseUrl: "http://127.0.0.1:4111", apiKey: "", sleep: async () => undefined };
const go = { messages: [{ role: "user" as const, content: "go" }] };

afterEach(() => vi.unstubAllGlobals());

describe("regression: gatewayModelTransport reads an engine's compute use", () => {
  it("parses usage.compute onto the completion (validated, share clamped)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({
      prompt_tokens: 10, completion_tokens: 2,
      compute: { device: "gpu", adapter: "A", gpuBusyShare: 1.4, layersOffloaded: 32, layersTotal: 32, decodeTokensPerSec: 70, peakVramBytes: "big" },
    })));
    const completion = await gatewayModelTransport(base).complete(go);
    expect(completion.compute).toMatchObject({ device: "gpu", gpuBusyShare: 1, layersOffloaded: 32, layersTotal: 32, decodeTokensPerSec: 70, peakVramBytes: null, gpuBusyMs: null });
    expect(completion.usage).toEqual({ inputTokens: 10, outputTokens: 2 });
  });

  it("carries no compute when the answer reported none", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => answer({ prompt_tokens: 10, completion_tokens: 2 })));
    const completion = await gatewayModelTransport(base).complete(go);
    expect(completion).not.toHaveProperty("compute");
  });
});
