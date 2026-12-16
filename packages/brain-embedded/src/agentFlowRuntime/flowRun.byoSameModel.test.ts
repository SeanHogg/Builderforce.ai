import { describe, expect, it } from "vitest";
import type { AgentFlowPlan, AgentFlowPolicy } from "../agentFlow";
import { childFlowPlan } from "./childFlowPlan";
import { createAgentFlowRun, type AgentFlowRun } from "./flowRun";

const PIN = { mode: "model", model: "acct/own-model" } as const;
const MANUAL: AgentFlowPolicy = { mode: "manual", disabled: [], executorModel: PIN };

describe("createAgentFlowRun - the viewer's own connected-account models", () => {
  it("regression: a Free viewer's pin on a model from their own connected account stays pinned at run time (the Agents tab shows it pinned)", () => {
    const run = createAgentFlowRun([], MANUAL, "free", new Set(["acct/own-model"]));
    expect(run.plan.executor.model).toEqual(PIN);
  });

  it("without the connected-account ids the same pin falls back to auto (the old, silently diverging behaviour)", () => {
    const run = createAgentFlowRun([], MANUAL, "free");
    expect(run.plan.executor.model).toEqual({ mode: "auto" });
  });
});

function runWith(plan: Partial<AgentFlowPlan>): AgentFlowRun {
  return { plan: { mode: "manual", coordinator: "builderforce", roster: [], reasons: [], reviewDistinctModel: true, ...plan } as AgentFlowPlan, tier: "paid", agents: [], spawnable: new Set(), localIds: new Set() };
}

describe("childFlowPlan - a reviewer pinned to the executor's model", () => {
  it("regression: keeps the person's pin and says the review is not a second opinion", () => {
    const run = runWith({ executor: { agent: "builderforce", model: PIN }, reviewer: { agent: "builderforce", model: PIN } });
    const plan = childFlowPlan(run, "review", "");
    expect(plan).toMatchObject({ ok: true, model: { selection: PIN, sameModelReview: "acct/own-model" } });
  });

  it("a reviewer pinned to a DIFFERENT model carries no notice", () => {
    const other = { mode: "model", model: "acct/other" } as const;
    const run = runWith({ executor: { agent: "builderforce", model: PIN }, reviewer: { agent: "builderforce", model: other } });
    const plan = childFlowPlan(run, "review", "");
    expect(plan.ok && plan.model?.sameModelReview).toBeUndefined();
  });
});
