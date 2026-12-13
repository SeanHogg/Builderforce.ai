import { describe, expect, it, vi } from "vitest";
import { runDueAgents, runDueObjects } from "./dueRun.js";
import type { DueObjectRow } from "./dueObjects.js";

const workforce = (busy: string[] = []) => ({
  assign: vi.fn((agentId: string) => (agentId === "broken" ? { ok: false as const, error: "budget reached" } : { ok: true as const })),
  assignments: vi.fn(() => busy.map((agentId) => ({ agentId, status: "running" }))),
  idle: vi.fn(async () => undefined),
});
const card = (id: string, kind: string, content: Record<string, unknown> = {}): DueObjectRow => ({ id, kind, content });

describe("runDueObjects", () => {
  it("regression: a due agent card directs its workforce agent, then waits for the workforce", async () => {
    const wf = workforce();
    const result = await runDueObjects(wf as never, ["sales"], [card("o1", "agent", { agentRef: "Sales", title: "Sales rep", description: "Chase leads" })]);
    expect(wf.assign).toHaveBeenCalledWith("sales", "Chase leads", "person");
    expect(wf.idle).toHaveBeenCalled();
    expect(result).toEqual({ ran: 1, failures: [] });
  });
  it("regression: a card seated from a manifest agent resolves through its manifest:<id> ref", async () => {
    const wf = workforce();
    const result = await runDueObjects(wf as never, ["sales"], [card("o1", "agent", { agentRef: "manifest:sales", title: "Anything", description: "Go" })]);
    expect(wf.assign).toHaveBeenCalledWith("sales", "Go", "person");
    expect(result.ran).toBe(1);
  });
  it("names a card that has nothing to run, and an agent card no workforce agent matches", async () => {
    const wf = workforce();
    const result = await runDueObjects(wf as never, ["sales"], [card("o1", "note", { title: "Digest" }), card("o2", "agent", { agentName: "Ghost" })]);
    expect(result.ran).toBe(0);
    expect(result.failures).toEqual(["Digest: a note card has nothing to run in the cloud", "Ghost: no agent of the workforce matches this card"]);
    expect(wf.idle).not.toHaveBeenCalled();
  });
  it("reports an agent that refuses the direction", async () => {
    const result = await runDueObjects(workforce() as never, ["broken"], [card("o1", "agent", { agentRef: "broken", title: "B" })]);
    expect(result).toEqual({ ran: 0, failures: ["B: budget reached"] });
  });
});

describe("runDueAgents", () => {
  it("regression: the container's due agents run through the same direction as the page's, one wording for a refusal", async () => {
    const wf = workforce();
    const result = await runDueAgents(
      wf as never,
      [{ objectId: "o1", agentId: "sales", brief: "Chase leads" }, { objectId: "o2", agentId: "broken", brief: "x" }],
      { unsupported: ["Digest: a note card has nothing to run in the container"] },
    );
    expect(wf.assign).toHaveBeenCalledWith("sales", "Chase leads", "person");
    expect(wf.idle).toHaveBeenCalled();
    expect(result).toEqual({ ran: 1, failures: ["Digest: a note card has nothing to run in the container", "broken: budget reached"] });
  });
  it("steers a busy agent and awaits nothing when nothing ran", async () => {
    const wf = workforce(["broken"]);
    const result = await runDueAgents(wf as never, [{ objectId: "o1", agentId: "broken", brief: "x" }]);
    expect(result.ran).toBe(0);
    expect(wf.idle).not.toHaveBeenCalled();
  });
});
