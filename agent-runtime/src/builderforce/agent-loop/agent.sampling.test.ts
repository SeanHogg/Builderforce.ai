/** The Agent hands its run's sampling inputs to the loop config every prompt (pipeline-bench D4), where the model policy reads them. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentLoopConfig } from "./agent-loop-config.js";

const h = vi.hoisted(() => ({ configs: [] as AgentLoopConfig[] }));
vi.mock("./agent-loop.js", () => ({
  agentLoop: (_prompts: unknown, _context: unknown, config: AgentLoopConfig) => {
    h.configs.push(config);
    return {
      async *[Symbol.asyncIterator]() {},
      result: async () => [],
    };
  },
}));

import { Agent } from "./agent.js";

const agent = () => new Agent({ model: { provider: "p", id: "m" } as never });

beforeEach(() => { h.configs.length = 0; });

describe("Agent.prompt: sampling", () => {
  it("regression: the run's sampling set by the host reaches the loop config", async () => {
    const a = agent();
    a.sampling = { temperature: 0.1, personaTemperature: 0.9 };
    await a.prompt([]);
    expect(h.configs[0]?.sampling).toEqual({ temperature: 0.1, personaTemperature: 0.9 });
  });

  it("no sampling set leaves the loop config without one, so the role table decides", async () => {
    await agent().prompt([]);
    expect(h.configs[0]).not.toHaveProperty("sampling");
  });
});
