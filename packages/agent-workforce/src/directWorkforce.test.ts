import { describe, expect, it, vi } from "vitest";
import type { Assignment, Workforce } from "./workforce.js";
import { directWorkforceAgent, runWorkforceAgentControl } from "./directWorkforce.js";

const ok = () => ({ ok: true as const, assignmentId: "x" });
const workforce = (assign: Workforce["assign"], assignments: Partial<Assignment>[] = [], cancelAgent: (id: string) => boolean = () => true) =>
  ({ assign, assignments: () => assignments as Assignment[], cancelAgent }) as unknown as Workforce;

describe("directWorkforceAgent", () => {
  it("assigns an idle agent, as the person", () => {
    const assign = vi.fn(ok);
    expect(directWorkforceAgent("research", " find X ", workforce(assign as never))).toEqual({ agentId: "research", ok: true, mode: "assign" });
    expect(assign).toHaveBeenCalledWith("research", "find X", "person");
  });

  it("steers a busy agent: it takes the request after its current work", () => {
    expect(directWorkforceAgent("research", "also Y", workforce(ok as never, [{ agentId: "research", status: "running" }]))).toMatchObject({ ok: true, mode: "steer" });
  });

  it("refuses an empty direction and reports a refused assign", () => {
    expect(directWorkforceAgent("a", "  ", workforce(ok as never))).toMatchObject({ ok: false, reason: "A direction is needed." });
    expect(directWorkforceAgent("a", "x", workforce((() => ({ ok: false, error: "nope" })) as never))).toEqual({ agentId: "a", ok: false, reason: "nope" });
  });

  it("regression: a station's Steer and Cancel go to the workforce itself", () => {
    const assign = vi.fn(ok);
    expect(runWorkforceAgentControl("steer", { agentId: "a", message: "go" }, workforce(assign as never))).toEqual({ ok: true });
    expect(runWorkforceAgentControl("cancel", { agentId: "a" }, workforce(ok as never, [], () => false))).toEqual({ ok: false, error: "Nothing of this agent is running or queued." });
  });
});
