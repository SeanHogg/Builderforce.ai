/**
 * The size an assignment is ADMITTED on is the size its run's first reservation is made at: one function (`firstTurnSize`), over the
 * persona (instructions and the environment's brief), the advertised tools, the context pack and the model policy's reply cap.
 */
import { describe, expect, it } from "vitest";
import type { ModelTransport, SpendMeter, TurnSize } from "@builderforce/agent-run";
import { createEnvAgentHost, type EnvAgentDeclaration } from "./createEnvAgentHost.js";
import type { EnvironmentToolPort } from "./envContract.js";

const developer: EnvAgentDeclaration = {
  id: "developer",
  role: "developer",
  tools: ["env.fs.read", "env.fs.write", "env.fs.list", "env.run"],
  instructions: "Work carefully. ".repeat(200),
  budget: { usd: 1 },
};

const environment = (): EnvironmentToolPort => ({ call: async () => ({ ok: true, result: {} }) });

function build(agent: EnvAgentDeclaration, facts = 3) {
  const reserved: Array<TurnSize | undefined> = [];
  const meter: SpendMeter = {
    spentMc: () => 0,
    unpricedCalls: () => 0,
    add: () => undefined,
    reserve: (size) => (reserved.push(size), { ok: true }),
  };
  const model: ModelTransport = { complete: async () => ({ content: "Done." }) };
  const host = createEnvAgentHost({
    agents: [agent],
    model,
    environment,
    store: () => ({ load: () => undefined, save: () => undefined }),
    human: { ask: async () => ({ kind: "paused" }) },
    context: { pack: () => ({ focus: [], facts: Array.from({ length: facts }, (_, i) => ({ key: `fact-${i}`, content: "An organisation objective, stated at length. ".repeat(20) })), recall: [] }) },
    spend: () => meter,
  });
  return { host, reserved };
}

describe("firstTurnSize through the real host", () => {
  it("regression: for an agent with tools and a role cap, the first reservation's size equals the size the assignment is admitted on", async () => {
    const { host, reserved } = build(developer);
    const prompt = "Fix the failing test in src/sum.ts.";
    const admitted = host.firstTurnSize("developer", prompt);
    const { runId } = await host.start("developer", { task: prompt, correlation: { environmentId: "e", runtimeId: "r", correlationId: "c" } });
    await host.settled(runId);
    expect(reserved[0]).toEqual(admitted);
    // It counts what only the kernel used to: the persona, the tool schemas, the pack, and the role cap on the reply.
    expect(admitted.inputTokens).toBeGreaterThan(1_000);
    expect(admitted.maxOutputTokens).toBeGreaterThan(0);
  });

  it("regression: admission counts the persona, the tools and the pack: dropping any of them lowers the size", () => {
    const full = build(developer).host.firstTurnSize("developer", "Task.");
    const noPersona = build({ ...developer, instructions: "" }).host.firstTurnSize("developer", "Task.");
    const noTools = build({ ...developer, tools: [] }).host.firstTurnSize("developer", "Task.");
    const noPack = build(developer, 0).host.firstTurnSize("developer", "Task.");
    expect(noPersona.inputTokens).toBeLessThan(full.inputTokens);
    expect(noTools.inputTokens).toBeLessThan(full.inputTokens);
    expect(noPack.inputTokens).toBeLessThan(full.inputTokens);
  });

  it("refuses an agent the host does not hold", () => {
    expect(() => build(developer).host.firstTurnSize("ghost", "Task.")).toThrow(/ghost/);
  });
});
