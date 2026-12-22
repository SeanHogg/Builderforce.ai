import { expect, it, vi } from "vitest";
import { ModelTransportError, type RunPorts } from "../../src/contract.js";
import { runAgent } from "../../src/runAgent.js";
import * as context from "../../src/turnContext.js";
import { TEST_POLICY, TEST_TASK } from "../support/policyContext.js";

it("regression: a model retry reuses one context render while isolating request arrays", async () => {
  const render = vi.spyOn(context, "withVolatileTail");
  const requests: string[] = [];
  const ports: RunPorts = {
    model: { complete: async request => {
      requests.push(JSON.stringify(request.messages));
      if (requests.length === 1) {
        request.messages.pop();
        throw new ModelTransportError("retry", 429);
      }
      return { content: "The review is complete." };
    } },
    capabilities: { capabilities: new Set() },
    store: { load: () => undefined, save() {} },
    events: { emit() {} },
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: [], recall: ["retained context"] }) },
  };
  try {
    await runAgent({ task: { ...TEST_TASK, prompt: "Review the module" }, ports,
      policy: { ...TEST_POLICY, modelStart: { model: "opus", strict: true } }, maxSteps: 1 });
    expect(requests).toHaveLength(2);
    expect(requests[0]).toContain("retained context");
    expect(requests[1]).toBe(requests[0]);
    expect(render).toHaveBeenCalledTimes(1);
  } finally { render.mockRestore(); }
});
