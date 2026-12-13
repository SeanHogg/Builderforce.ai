import { describe, expect, it } from "vitest";
import type { WorkforceEvent } from "./events.js";
import { isManifestAgentRef, manifestAgentIdOf, manifestAgentRef, workforceChatEntry, workforceChatEventId } from "./chatEvents.js";

const stamp = { seq: 7, ts: 1000, workforceId: "app/web/Growth" };
const ev = (body: Record<string, unknown>): WorkforceEvent => ({ ...stamp, ...body }) as WorkforceEvent;

describe("workforceChatEntry (which workforce events are chat messages)", () => {
  it("reads an assignment, a finished report, an approval request and a failure as agent messages", () => {
    expect(workforceChatEntry(ev({ type: "task.assigned", agentId: "research", runId: "r", task: "Find leads", by: "person" })))
      .toMatchObject({ kind: "assignment", agentId: "research", task: "Find leads" });
    expect(workforceChatEntry(ev({ type: "run.settled", agentId: "research", runId: "r", outcome: "finished", output: " Found 3. " })))
      .toMatchObject({ kind: "report", agentId: "research", output: "Found 3." });
    expect(workforceChatEntry(ev({ type: "approval.requested", approvalId: "a", agentId: "sales", tool: "external.email", summary: "Send to Bob" })))
      .toMatchObject({ kind: "approval", agentId: "sales", tool: "external.email", summary: "Send to Bob" });
    expect(workforceChatEntry(ev({ type: "run.settled", agentId: "sales", runId: "r", outcome: "failed", error: "budget" })))
      .toMatchObject({ kind: "failure", agentId: "sales", reason: "budget" });
  });

  it("keeps kernel steps, spend, silent finishes, cancels and bus traffic out of Chat", () => {
    for (const body of [
      { type: "run.event", agentId: "a", runId: "r", kind: "model.completed", step: 1 },
      { type: "budget.updated", spentMc: 1 },
      { type: "run.settled", agentId: "a", runId: "r", outcome: "finished" },
      { type: "run.settled", agentId: "a", runId: "r", outcome: "cancelled" },
      { type: "message.sent", from: "a", to: ["b"], event: "lead", eventId: "e", summary: "s" },
    ]) expect(workforceChatEntry(ev(body))).toBeNull();
  });

  it("gives each event a stable id (one timeline row however often it is heard) that a fresh launch reusing seq does not collide with", () => {
    const body = { type: "task.assigned", agentId: "a", runId: "r", task: "t", by: "host" };
    expect(workforceChatEntry(ev(body))?.id).toBe(workforceChatEntry(ev(body))?.id);
    expect(workforceChatEventId({ ...stamp, ts: 2000 })).not.toBe(workforceChatEventId(stamp));
  });

  it("keys a manifest agent as manifest:<id>", () => {
    expect(manifestAgentRef("research")).toBe("manifest:research");
    expect(isManifestAgentRef("manifest:research")).toBe(true);
    expect(isManifestAgentRef("agent:12")).toBe(false);
    expect(manifestAgentIdOf("manifest:research")).toBe("research");
    expect(manifestAgentIdOf("manifest:")).toBeNull();
  });
});
