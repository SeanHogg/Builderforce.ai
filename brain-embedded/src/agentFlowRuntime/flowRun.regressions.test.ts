import { describe, expect, it } from "vitest";
import type { AgentFlowPolicy } from "../agentFlow";
import type { LocalAgentOption } from "../localAgents";
import { childFlowPlan, flowPickFields } from "./childFlowPlan";
import { createAgentFlowRun } from "./flowRun";

const agent = (id: string, label: string): LocalAgentOption => ({ id, label, available: true });
const CLAUDE = agent("claude-code", "Claude Code");
const CODEX = agent("codex", "Codex");
const AUTO: AgentFlowPolicy = { mode: "auto", disabled: [] };

describe("Agent Flow role planning", () => {
  it("regression: under auto routing the reviewer excludes the model that actually served the writer", () => {
    // The owner's RunSpec names no model under auto routing: the models that served its turns are what the reviewer avoids.
    const out = flowPickFields({ excludeOwnerModel: true }, {}, ["vendor/served-writer"]);
    expect(out).toEqual({ excludeModels: ["vendor/served-writer"] });
    // Served and requested together, and the executor's pinned model beside them.
    expect(flowPickFields({ excludeModels: ["pinned/exec"], excludeOwnerModel: true }, {}, ["a/served", "b/requested"]).excludeModels).toEqual(["pinned/exec", "a/served", "b/requested"]);
  });

  it("regression: signed out on a local model, Auto Flow spawns a BuilderForce reviewer on that local model", () => {
    const run = createAgentFlowRun([], AUTO, "signedOut");
    expect(childFlowPlan(run, "review", "", "local/bfi-serve/judge")).toEqual({
      ok: true,
      model: { selection: { mode: "model", model: "local/bfi-serve/judge" } },
    });
    // A cloud model of the owner is not a model the signed-out reviewer may use: still refused with the fix.
    expect(childFlowPlan(run, "review", "", "vendor/cloud").ok).toBe(false);
  });

  it("regression: the executor agent cannot be spawned as its own reviewer", () => {
    const run = createAgentFlowRun([CLAUDE, CODEX], AUTO, "paid");
    expect(run.plan.executor.agent).toBe("claude-code");
    const asReviewer = childFlowPlan(run, "review", "claude-code");
    expect(asReviewer.ok).toBe(false);
    expect(asReviewer.ok === false && asReviewer.error).toContain("Codex (codex)");
    expect(childFlowPlan(run, "verify", "claude-code").ok).toBe(false);
    // The reverse: the reviewer agent does not make the change it reviews.
    const asExecutor = childFlowPlan(run, "code", "codex");
    expect(asExecutor.ok).toBe(false);
    expect(asExecutor.ok === false && asExecutor.error).toContain("Claude Code (claude-code)");
    // Each agent may fill its own role.
    expect(childFlowPlan(run, "review", "codex")).toEqual({ ok: true });
    expect(childFlowPlan(run, "code", "claude-code")).toEqual({ ok: true });
  });
});
