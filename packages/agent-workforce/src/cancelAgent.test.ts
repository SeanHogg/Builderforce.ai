/** A person cancels ONE agent from its station: its queued and running work is cancelled, other agents' work is not. */
import { describe, expect, it } from "vitest";
import type { ModelTransport } from "@builderforce/agent-run";
import type { EnvironmentToolPort } from "@builderforce/agent-env";
import { readWorkforce } from "./org.js";
import { createWorkforce } from "./workforce.js";

const noEnvironment = (): EnvironmentToolPort => ({ call: async (tool) => ({ ok: false, refusal: { code: "tool-not-allowed", tool, detail: "none" } }) });

function setup() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let started!: () => void;
  const firstTurn = new Promise<void>((resolve) => (started = resolve));
  const model: ModelTransport = {
    async complete() {
      started();
      await gate;
      return { content: "Done.", usage: { pricedMc: 1, inputTokens: 1, outputTokens: 1 } };
    },
  };
  const workforce = createWorkforce({
    org: readWorkforce({ name: "Cancel", agents: { writer: { role: "writer", tools: [] }, editor: { role: "editor", tools: [] } } }),
    model,
    environment: noEnvironment,
    correlation: { environmentId: "env-1", runtimeId: "rt-1" },
    limits: { concurrentRuns: 1 },
  });
  return { workforce, release, firstTurn };
}

describe("workforce.cancelAgent", () => {
  it("regression: cancels the agent's running run and its queued task, and leaves another agent's task queued", async () => {
    const { workforce, release, firstTurn } = setup();
    await workforce.start();
    workforce.assign("writer", "First.");
    workforce.assign("writer", "Second.");
    workforce.assign("editor", "Other.");
    await firstTurn;
    expect(workforce.cancelAgent("writer")).toBe(true);
    release();
    await workforce.idle();
    const status = (agentId: string) => workforce.assignments().filter((entry) => entry.agentId === agentId).map((entry) => entry.status);
    expect(status("writer")).toEqual(["cancelled", "cancelled"]);
    expect(status("editor")).toEqual(["finished"]);
  });

  it("answers false when the agent has nothing running or queued", async () => {
    const { workforce } = setup();
    await workforce.start();
    expect(workforce.cancelAgent("writer")).toBe(false);
  });
});
