import { describe, expect, it } from "vitest";
import type { AgentFlowPolicy } from "../agentFlow";
import type { LocalAgentOption } from "../localAgents";
import { agentFlowDirective, withAgentFlowDirective } from "./flowDirective";
import { childFlowPlan, flowPickFields, flowRoleOf } from "./childFlowPlan";
import { createAgentFlowRun, refuseAsAgent } from "./flowRun";

const agent = (id: string, label: string, available = true): LocalAgentOption => ({ id, label, available });
const CLAUDE = agent("claude-code", "Claude Code");
const CODEX = agent("codex", "Codex");
const KIMI = agent("kimi", "Kimi");
const AUTO: AgentFlowPolicy = { mode: "auto", disabled: [] };

describe("agentFlowDirective", () => {
  it("Auto Flow names the executor, the reviewer and the roster", () => {
    const text = agentFlowDirective(createAgentFlowRun([CLAUDE, CODEX], AUTO, "paid"), "run", "work");
    expect(text).toContain("Auto Flow");
    expect(text).toContain('Executor: Claude Code (claude-code). Start it with spawn_agent as_agent="claude-code" role="code"');
    expect(text).toContain('Reviewer: Codex (codex). Start it with spawn_agent as_agent="codex" role="review"');
    expect(text).toContain("Only these installed agents may be spawned as as_agent: Claude Code (claude-code), Codex (codex)");
    expect(text).toContain("The reviewer must not be the executor");
  });

  it("regression: a Work run's directive names the executor and reviewer from the user's Manual pins", () => {
    const manual: AgentFlowPolicy = { mode: "manual", disabled: [], executor: "codex", reviewer: "builderforce", reviewerModel: { mode: "model", model: "local/ollama/judge" } };
    const text = agentFlowDirective(createAgentFlowRun([CLAUDE, CODEX], manual, "paid"), "run", "work");
    expect(text).toContain("Manual");
    expect(text).toContain('Executor: Codex (codex). Start it with spawn_agent as_agent="codex" role="code"');
    expect(text).toContain("Reviewer: BuilderForce.");
    expect(text).toContain("local/ollama/judge");
    expect(text).not.toContain('as_agent="claude-code" role="code"');
  });

  it("names an independent BuilderForce clone on a different model when no other agent is ready", () => {
    const text = agentFlowDirective(createAgentFlowRun([], AUTO, "free"), "run", "work");
    expect(text).toContain("Executor: BuilderForce.");
    expect(text).toContain("Reviewer: an independent BuilderForce clone on a different model");
    expect(text).toContain("spawn only BuilderForce clones");
  });

  it("regression: a clone reviewer holding the person's model pin is described as the clone on that model, with no contradicting 'must not be the model' rule", () => {
    const pinned: AgentFlowPolicy = { mode: "manual", disabled: [], executor: "builderforce", reviewerModel: { mode: "model", model: "gpt-x" } };
    const text = agentFlowDirective(createAgentFlowRun([], pinned, "paid"), "run", "work");
    expect(text).toContain("Reviewer: an independent BuilderForce clone running on the model the person pinned (gpt-x).");
    expect(text).not.toContain("on a different model");
    expect(text).not.toContain("it must not be the model that wrote the change");
    expect(text).not.toContain("Reviewer: BuilderForce.");
  });

  it("regression: a clone reviewer pinned to a POOL keeps the 'must not be the model that wrote the change' clause and names the pool", () => {
    const pool: AgentFlowPolicy = { mode: "manual", disabled: [], executor: "builderforce", reviewerModel: { mode: "byo_pool" } };
    const text = agentFlowDirective(createAgentFlowRun([], pool, "paid"), "run", "work");
    expect(text).toContain("Reviewer: an independent BuilderForce clone on a different model, from the pool the person pinned.");
    expect(text).toContain("it must not be the model that wrote the change");
  });

  it("says a signed-out BuilderForce role cannot run on the pool", () => {
    const text = agentFlowDirective(createAgentFlowRun([CODEX], { mode: "manual", disabled: [], executor: "builderforce" }, "signedOut"), "run", "work");
    expect(text).toContain("cannot run on the BuilderForce pool");
  });

  it("Chat mode and sub-agents get no role directive", () => {
    const run = createAgentFlowRun([CLAUDE, CODEX], AUTO, "paid");
    expect(agentFlowDirective(run, "run", "chat")).toBe("");
    expect(agentFlowDirective(run, "subagent", "work")).toBe("");
  });

  it("a run with no chat mode is a Work run", () => {
    expect(agentFlowDirective(createAgentFlowRun([CLAUDE], AUTO, "paid"), "run", undefined)).toContain("Executor");
  });
});

describe("withAgentFlowDirective", () => {
  const hooks = { onStop: async () => null } as never;

  it("attaches the text and keeps the workspace's rules and hooks", () => {
    const run = createAgentFlowRun([CLAUDE, CODEX], AUTO, "paid");
    const out = withAgentFlowDirective({ rules: "be kind", hooks }, run, "run", "work");
    expect(out?.rules).toBe("be kind");
    expect(out?.hooks).toBe(hooks);
    expect(out?.agentFlow).toContain("Executor");
  });

  it("injects nothing in Chat mode: the base is returned as it was", () => {
    const base = { rules: "r", hooks };
    expect(withAgentFlowDirective(base, createAgentFlowRun([CLAUDE], AUTO, "paid"), "run", "chat")).toBe(base);
    expect(withAgentFlowDirective(undefined, createAgentFlowRun([CLAUDE], AUTO, "paid"), "run", "chat")).toBeUndefined();
  });

  it("creates directives when the workspace has none", () => {
    expect(withAgentFlowDirective(undefined, createAgentFlowRun([CLAUDE], AUTO, "paid"), "run", "work")?.agentFlow).toContain("Executor");
  });
});

describe("refuseAsAgent", () => {
  const run = createAgentFlowRun([CLAUDE, KIMI, agent("gemini", "Gemini CLI", false)], { mode: "auto", disabled: ["kimi"] }, "paid");

  it("regression: an agent the person disabled cannot be spawned, and the error names who can", () => {
    const refusal = refuseAsAgent(run, "kimi");
    expect(refusal).toContain("not on this run's Agent Flow roster");
    expect(refusal).toContain("claude-code");
  });

  it("is case-insensitive", () => {
    expect(refuseAsAgent(run, "KIMI")).toBeDefined();
  });

  it("lets a roster agent, BuilderForce, a workspace agent and an unavailable agent (its own reason) through", () => {
    expect(refuseAsAgent(run, "claude-code")).toBeUndefined();
    expect(refuseAsAgent(run, "builderforce")).toBeUndefined();
    expect(refuseAsAgent(run, "")).toBeUndefined();
    expect(refuseAsAgent(run, "Ada")).toBeUndefined();
    expect(refuseAsAgent(run, "gemini")).toBeUndefined();
  });

  it("a Manual pin of a disabled agent still lets it be spawned: the person chose it", () => {
    const pinned = createAgentFlowRun([CLAUDE, KIMI], { mode: "manual", disabled: ["kimi"], executor: "kimi" }, "paid");
    expect(refuseAsAgent(pinned, "kimi")).toBeUndefined();
  });
});

describe("childFlowPlan", () => {
  const pinnedExecutor: AgentFlowPolicy = { mode: "manual", disabled: [], executorModel: { mode: "model", model: "big/model" } };

  it("applies the model the person pinned to the role a BuilderForce child fills", () => {
    const plan = childFlowPlan(createAgentFlowRun([], pinnedExecutor, "paid"), "code", "");
    expect(plan).toEqual({ ok: true, model: { selection: { mode: "model", model: "big/model" } } });
  });

  it("leaves the owner's pick alone when the role runs on the pool (auto)", () => {
    expect(childFlowPlan(createAgentFlowRun([], AUTO, "paid"), "code", "")).toEqual({ ok: true });
  });

  it("a free account's model pin is not honoured: the role stays on the pool", () => {
    expect(childFlowPlan(createAgentFlowRun([], pinnedExecutor, "free"), "code", "")).toEqual({ ok: true });
  });

  it("the review child excludes the executor's model when BuilderForce holds both roles", () => {
    const plan = childFlowPlan(createAgentFlowRun([], pinnedExecutor, "paid"), "review", "");
    expect(plan).toEqual({ ok: true, model: { excludeModels: ["big/model"], excludeOwnerModel: true } });
  });

  it("a BuilderForce reviewer runs on the model the person pinned for it", () => {
    const policy: AgentFlowPolicy = { mode: "manual", disabled: [], executor: "codex", reviewer: "builderforce", reviewerModel: { mode: "model", model: "other/model" } };
    expect(childFlowPlan(createAgentFlowRun([CODEX], policy, "paid"), "verify", "")).toEqual({
      ok: true,
      model: { selection: { mode: "model", model: "other/model" } },
    });
  });

  it("no distinct-model exclusion when another agent reviews", () => {
    expect(childFlowPlan(createAgentFlowRun([CODEX], { mode: "manual", disabled: [], executor: "builderforce" }, "paid"), "review", "")).toEqual({ ok: true });
  });

  it("a local agent runs on its own model and an unrelated role is not planned", () => {
    const run = createAgentFlowRun([CLAUDE, CODEX], pinnedExecutor, "paid");
    // The executor is claude-code here (codex reviews), so the executor's own agent is the one a code slice may name.
    expect(childFlowPlan(run, "code", "claude-code")).toEqual({ ok: true });
    expect(childFlowPlan(run, "explore", "codex")).toEqual({ ok: true });
    expect(childFlowPlan(run, "explore", "")).toEqual({ ok: true });
  });

  it("signed out with no model: a BuilderForce role falls back to an installed agent that does not hold the other role", () => {
    const run = createAgentFlowRun([CLAUDE, CODEX], { mode: "manual", disabled: [], executor: "builderforce" }, "signedOut");
    expect(run.plan.reviewer?.agent).toBe("claude-code");
    expect(childFlowPlan(run, "code", "")).toEqual({ ok: true, asAgent: "codex" });
  });

  it("signed out with nothing to fall back to: an error that names the fix", () => {
    const none = childFlowPlan(createAgentFlowRun([], AUTO, "signedOut"), "code", "");
    expect(none.ok).toBe(false);
    expect(none.ok === false && none.error).toContain("sign in, or choose a model on this device");
    // The only ready agent already holds the other role, so it cannot also stand in.
    const only = childFlowPlan(createAgentFlowRun([CODEX], { mode: "manual", disabled: [], executor: "builderforce" }, "signedOut"), "code", "");
    expect(only.ok).toBe(false);
  });
});

describe("flowPickFields", () => {
  it("keeps the owner's pick with no flow model", () => {
    expect(flowPickFields(undefined, { model: "m", modelStrict: true, routingMode: "auto" }, "m")).toEqual({ model: "m", modelStrict: true, routingMode: "auto" });
    expect(flowPickFields(undefined, {}, undefined)).toEqual({});
  });

  it("a pinned model replaces the owner's pick and is strict", () => {
    expect(flowPickFields({ selection: { mode: "model", model: "role/model" } }, { model: "m", routingMode: "auto" }, "m")).toEqual({ model: "role/model", modelStrict: true });
  });

  it("the BYO pool routes by the person's accounts without a model", () => {
    expect(flowPickFields({ selection: { mode: "byo_pool" } }, { model: "m", modelStrict: true }, "m")).toEqual({ routingMode: "byo_pool" });
  });

  it("the reviewer excludes the executor's model, including the owner's own, and is not pinned to it", () => {
    const out = flowPickFields({ excludeModels: ["a/x"], excludeOwnerModel: true }, { model: "owner/m" }, "owner/m");
    expect(out).toEqual({ excludeModels: ["a/x", "owner/m"] });
  });

  it("regression: a model a PERSON pinned (strict or explicit pinned) is never excluded, even when the plan demands a distinct review", () => {
    expect(flowPickFields({ excludeModels: ["a/x"], excludeOwnerModel: true }, { model: "owner/m", modelStrict: true }, "owner/m"))
      .toEqual({ model: "owner/m", modelStrict: true, excludeModels: ["a/x"] });
    expect(flowPickFields({ excludeOwnerModel: true }, { model: "owner/m", pinned: true }, "owner/m")).toEqual({ model: "owner/m" });
  });

  it("keeps the owner's pick when it is not an excluded model", () => {
    expect(flowPickFields({ excludeModels: ["a/x"] }, { model: "keep/m" }, undefined)).toEqual({ model: "keep/m", excludeModels: ["a/x"] });
  });
});

describe("flowRoleOf", () => {
  it("maps code to the executor and review/verify to the reviewer", () => {
    expect(flowRoleOf("code")).toBe("executor");
    expect(flowRoleOf("review")).toBe("reviewer");
    expect(flowRoleOf("verify")).toBe("reviewer");
    expect(flowRoleOf("explore")).toBeUndefined();
  });
});
