/** The relay transport sends what the model policy decided (pipeline-bench D4): the turn's sampling, and a hard pin as one. */
import { describe, expect, it } from "vitest";
import { toWireBody } from "./relayModelTransport.js";

const messages = [{ role: "user" as const, content: "go" }];

describe("toWireBody: sampling and strictness", () => {
  it("regression: the relay transport sends the turn's sampling as temperature and top_p", () => {
    expect(toWireBody({ messages, sampling: { temperature: 0, topP: 0.5 } })).toMatchObject({ temperature: 0, top_p: 0.5 });
    expect(toWireBody({ messages, sampling: { temperature: 0.2 } })).not.toHaveProperty("top_p");
  });

  it("sends no sampling of its own when the request carries none", () => {
    expect(toWireBody({ messages })).not.toHaveProperty("temperature");
  });

  it("regression: the relay transport sends strict for a pinned model, never for a seed or a model-less request", () => {
    expect(toWireBody({ messages, model: "m", strict: true })).toMatchObject({ model: "m", strict: true });
    expect(toWireBody({ messages, model: "m" })).not.toHaveProperty("strict");
    expect(toWireBody({ messages, strict: true })).not.toHaveProperty("strict");
  });
});

// That an escalated or strict-failover turn ASKS strictly is proven through the run itself
// (`packages/agent-run/test/model/escalationStrict.test.ts`); this transport only sends what the request says (above).
