import { describe, expect, it } from "vitest";
import type { LocalAgentOption } from "@seanhogg/builderforce-brain-embedded";
import { createAgentFlowRun } from "../agents/agentFlowRun";
import { childRequestOf, resolveChildPersona, type SubagentToolDeps } from "./childPersona";

const AGENTS: LocalAgentOption[] = [
  { id: "claude-code", label: "Claude Code", available: true },
  { id: "kimi", label: "Kimi", available: true },
  { id: "codex", label: "Codex", available: true },
];

function deps(flow?: ReturnType<typeof createAgentFlowRun>): SubagentToolDeps {
  return { localAgents: async () => AGENTS, ...(flow ? { agentFlow: flow } : {}) };
}

describe("resolveChildPersona under an Agent Flow", () => {
  it("regression: a disabled agent cannot be spawned, with an error the model can read", async () => {
    const flow = createAgentFlowRun(AGENTS, { mode: "auto", disabled: ["kimi"] }, "paid");
    const who = await resolveChildPersona(deps(flow), "kimi", "code");
    expect(who.ok).toBe(false);
    expect(who.ok === false && who.error).toContain("not on this run's Agent Flow roster");
  });

  it("without an Agent Flow a ready agent is spawned as before", async () => {
    const who = await resolveChildPersona(deps(), "kimi", "code");
    expect(who).toMatchObject({ ok: true, runtime: { agentId: "kimi" } });
  });

  it("a roster agent still runs on its own runtime", async () => {
    const flow = createAgentFlowRun(AGENTS, { mode: "auto", disabled: ["kimi"] }, "paid");
    expect(await resolveChildPersona(deps(flow), "claude-code", "code")).toMatchObject({ ok: true, runtime: { agentId: "claude-code" } });
  });

  it("a BuilderForce child carries the model the person pinned for its role", async () => {
    const flow = createAgentFlowRun([], { mode: "manual", disabled: [], executorModel: { mode: "model", model: "big/model" } }, "paid");
    const who = await resolveChildPersona({ agentFlow: flow }, "", "code");
    expect(who).toMatchObject({ ok: true, flowModel: { selection: { mode: "model", model: "big/model" } } });
    if (who.ok) expect(childRequestOf(who).flowModel).toEqual({ selection: { mode: "model", model: "big/model" } });
  });

  it("the review child carries the executor's model to avoid", async () => {
    const flow = createAgentFlowRun([], { mode: "manual", disabled: [], executorModel: { mode: "model", model: "big/model" } }, "paid");
    const who = await resolveChildPersona({ agentFlow: flow }, "", "review");
    expect(who).toMatchObject({ ok: true, flowModel: { excludeModels: ["big/model"], excludeOwnerModel: true } });
  });

  it("signed out, a BuilderForce role with no model runs on an installed agent that is not the other role's holder", async () => {
    const flow = createAgentFlowRun(AGENTS, { mode: "manual", disabled: [], executor: "builderforce", reviewer: "claude-code" }, "signedOut");
    const who = await resolveChildPersona(deps(flow), "", "code");
    expect(who).toMatchObject({ ok: true, runtime: { agentId: "codex" } });
  });

  it("signed out with nobody to stand in: the error names the fix", async () => {
    const flow = createAgentFlowRun([], { mode: "auto", disabled: [] }, "signedOut");
    const who = await resolveChildPersona({ agentFlow: flow }, "", "code");
    expect(who.ok).toBe(false);
    expect(who.ok === false && who.error).toContain("sign in, or choose a model on this device");
  });
});
