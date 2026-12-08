/** The status says when the budget stopped the workforce, and whether an estimate counted toward it. */
import { describe, expect, it } from "vitest";
import type { ModelCompletion, ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { readWorkforce } from "./org.js";
import { workforceStatus } from "./status.js";
import { createWorkforce } from "./workforce.js";

const noEnvironment = (): EnvironmentToolPort => ({ call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) });

async function run(completion: ModelCompletion, usdPerDay: number) {
  const model: ModelTransport = { async complete() { return completion; } };
  const workforce = createWorkforce({
    org: readWorkforce({ name: "Capped", agents: { writer: { role: "writer", tools: [] } }, capabilities: { workforce: { budget: { usdPerDay } } } }),
    model,
    environment: noEnvironment,
    correlation: { environmentId: "env-1", runtimeId: "rt-1" },
  });
  await workforce.start();
  workforce.assign("writer", "Draft a post.");
  await workforce.idle();
  return workforceStatus(workforce.org, workforce);
}

describe("the workforce status's budget stop", () => {
  it("regression: a stop that counted an unpriced turn carries estimated", async () => {
    expect(await run({ content: "Done." }, 0.001)).toMatchObject({ priceUnknown: true, budgetReached: { estimated: true } });
  });

  it("a stop on a measured price is not estimated", async () => {
    const status = await run({ content: "Done.", usage: { costMc: 500, pricedMc: 500, inputTokens: 10, outputTokens: 5 } }, 0.001);
    expect(status).toMatchObject({ priceUnknown: false, budgetReached: { estimated: false } });
  });

  it("is null while the budget holds", async () => {
    expect((await run({ content: "Done.", usage: { pricedMc: 1, inputTokens: 1, outputTokens: 1 } }, 5)).budgetReached).toBeNull();
  });
});
