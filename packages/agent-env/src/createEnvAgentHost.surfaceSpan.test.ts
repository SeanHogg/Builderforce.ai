/**
 * createEnvAgentHost — the host's own setup is measured as the run's `surface` span (pipeline-bench D6): one closed span on the
 * run's workflow sink, before any stage of the run itself.
 */
import { describe, expect, it } from "vitest";
import type { WorkflowMetric } from "@builderforce/agent-run";
import { createEnvAgentHost, ENV_AGENT_ENTRY_POINT, type EnvAgentDeclaration } from "./createEnvAgentHost.js";

const AGENT: EnvAgentDeclaration = { id: "coordinator", role: "coordinator", tools: ["env.fs.list"] };

describe("createEnvAgentHost — the surface span", () => {
  it("regression: the host's setup is ONE closed `surface` span on the run's workflow sink, before the run's own stages", async () => {
    const metrics: WorkflowMetric[] = [];
    const host = createEnvAgentHost({
      agents: [AGENT],
      model: { complete: async () => ({ content: "Plan: nothing to do." }) },
      environment: () => ({ call: async () => ({ ok: true, result: { entries: [] } }) }),
      store: () => ({ load: () => undefined, save: () => undefined }),
      human: { ask: async () => ({ kind: "paused" as const }) },
      context: { pack: () => ({ focus: [], facts: [], recall: [] }) },
      events: { emit: () => undefined, workflow: (metric) => void metrics.push(metric) },
      newRunId: () => "run-surface",
    });
    const { runId } = await host.start(AGENT.id, { task: "Plan the fix for the failing sum test.", correlation: { environmentId: "env-1", runtimeId: "rt-1" } });
    const outcome = await host.settled(runId);
    expect(outcome.kind).toBe("finished");
    const ofRun = metrics.filter((m) => m.runId === runId);
    expect(ofRun.filter((m) => m.stage === "surface" && m.status !== "running")).toEqual([
      expect.objectContaining({ stage: "surface", status: "completed", step: 0, entryPoint: ENV_AGENT_ENTRY_POINT, durationMs: expect.any(Number) }),
    ]);
    // Measured first: no stage of the run itself opens before the host's setup.
    expect(ofRun[0]!.stage).toBe("surface");
  });
});
