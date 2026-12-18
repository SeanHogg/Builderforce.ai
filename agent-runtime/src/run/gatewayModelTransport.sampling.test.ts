/** The gateway transport sends what the model policy decided (pipeline-bench D4): the turn's sampling, and a hard pin as one. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { samplingFields, type ModelRequest } from "@builderforce/agent-run";
import { gatewayModelTransport } from "@builderforce/agent-run/gateway-transport";

function sentBody(request: ModelRequest): Promise<Record<string, unknown>> {
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return gatewayModelTransport({ baseUrl: "https://gw.test", apiKey: "k" })
    .complete(request)
    .then(() => JSON.parse(fetchMock.mock.calls[0]![1].body as string) as Record<string, unknown>);
}

const go = [{ role: "user" as const, content: "go" }];

afterEach(() => vi.unstubAllGlobals());

describe("samplingFields", () => {
  it("is empty when the policy sent no sampling, and carries topP only when set", () => {
    expect(samplingFields(undefined)).toEqual({});
    expect(samplingFields({ temperature: 0 })).toEqual({ temperature: 0 });
    expect(samplingFields({ temperature: 0.2, topP: 0.9 })).toEqual({ temperature: 0.2, topP: 0.9 });
    expect(samplingFields({ topP: 0.9 })).toEqual({ topP: 0.9 });
  });
});

describe("gatewayModelTransport: sampling and strictness", () => {
  it("regression: gateway transport sends the turn's sampling from the request", async () => {
    const body = await sentBody({ messages: go, role: "plan", sampling: { temperature: 0, topP: 0.5 } });
    expect(body).toMatchObject({ temperature: 0, top_p: 0.5 });
  });

  it("sends no sampling of its own when the request carries none", async () => {
    const body = await sentBody({ messages: go });
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("top_p");
  });

  it("regression: gateway transport sends strict for a pinned model", async () => {
    expect(await sentBody({ messages: go, model: "m", strict: true })).toMatchObject({ model: "m", strict: true });
  });

  it("sends no strict flag for a seed model, nor for strict with no model named", async () => {
    expect(await sentBody({ messages: go, model: "m" })).not.toHaveProperty("strict");
    expect(await sentBody({ messages: go, strict: true })).not.toHaveProperty("strict");
  });
});

// That an escalated or strict-failover turn ASKS strictly is proven through the run itself
// (`packages/agent-run/test/model/escalationStrict.test.ts`); this transport only sends what the request says (above).
