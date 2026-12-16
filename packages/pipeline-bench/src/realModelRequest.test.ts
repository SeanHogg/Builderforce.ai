import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelTransport } from "@builderforce/agent-run";
import { requestOfStream, streamOverTransport } from "./realModel.js";

describe("requestOfStream — the recording's request shape", () => {
  it("regression: carries the Brain request's maxTokens to the transport", () => {
    expect(requestOfStream({ maxTokens: 2048, messages: [] } as never)).toEqual({ messages: [], maxTokens: 2048 });
  });

  it("regression: a Brain stream recorded over the transport asks with the same answer cap", async () => {
    const asked: ModelRequest[] = [];
    const transport: ModelTransport = { complete: async (request) => { asked.push(request); return { content: "ok" }; } };
    await streamOverTransport(transport)({ model: "m", modelStrict: true, maxTokens: 512, messages: [{ role: "user", content: "go" }] } as never);
    expect(asked[0]).toMatchObject({ model: "m", strict: true, maxTokens: 512 });
  });
});
