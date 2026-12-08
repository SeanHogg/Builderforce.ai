/**
 * `workforceLiveStatus` is the part of a status a per-event reader needs (agents, approvals, recent assignments): it reads the
 * workforce's live state and never its event history, and `workforceStatus` carries exactly the same rows.
 */
import { describe, expect, it } from "vitest";
import { createEventLog } from "./events.js";
import type { WorkforceOrg } from "./org.js";
import { workforceLiveStatus, workforceStatus } from "./status.js";
import type { Assignment, PendingApproval } from "./workforce.js";

const org = { name: "Fixture", autonomy: "supervised", agents: [{ id: "a", role: "writer", tools: [], triggers: [] }, { id: "b", role: "editor", tools: [], triggers: [] }] } as unknown as WorkforceOrg;
const assignments: Assignment[] = [{ id: "t1", agentId: "a", task: "Write.", by: "host", depth: 0, status: "running" }];
const approvals: PendingApproval[] = [{ id: "p1", agentId: "b", runId: "r", tool: "external_publish", reason: "External action.", args: {} }];

describe("workforceLiveStatus", () => {
  it("regression: reads no event history, and is the same rows workforceStatus carries", () => {
    const log = createEventLog();
    let historyReads = 0;
    const source = { events: { history: () => (historyReads += 1, log.history()) }, assignments: () => assignments, approvals: () => approvals, spentMc: () => 0, capMc: undefined };
    const live = workforceLiveStatus(org, source);
    expect(historyReads).toBe(0);
    expect(live.agents).toEqual([
      { id: "a", role: "writer", department: null, status: "running", task: "Write." },
      { id: "b", role: "editor", department: null, status: "idle", task: null },
    ]);
    expect(live.approvals).toEqual([{ id: "p1", agentId: "b", tool: "external_publish", reason: "External action." }]);
    const full = workforceStatus(org, source);
    expect({ agents: full.agents, approvals: full.approvals, assignments: full.assignments }).toEqual(live);
  });
});
