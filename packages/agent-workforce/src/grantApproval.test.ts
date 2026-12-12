import { describe, expect, it, vi } from "vitest";
import type { RequestedGrants } from "./grantTypes.js";
import {
  GRANTS_NEEDS_REAPPROVAL_MESSAGE,
  GRANTS_NOT_APPROVED_MESSAGE,
  approvalCovers,
  approveGrants,
  grantFingerprint,
  grantsOutsideApproval,
  needsReapprovalDetail,
  parseGrantApproval,
  parseRequestedGrants,
  reviewUnattended,
} from "./grantApproval.js";

const base = (): RequestedGrants => ({
  name: "growth",
  autonomy: "supervised",
  agents: [
    { id: "sales", role: "sales", lead: false, executive: false, tools: ["external.message.send", "intel.sources.read"], externalTools: ["external.message.send"], budget: { usd: 0.5 } },
    { id: "writer", role: "writer", lead: true, executive: false, tools: [], externalTools: [], budget: {} },
  ],
  externalActions: [{ tool: "external.message.send", agents: ["sales"], simulated: true, effect: "approval" }],
  alwaysApprove: ["external.message.send"],
  sources: [{ id: "hn", connector: "fixture", enabled: true, fixture: true }],
  networkSources: [],
  ceiling: { usdPerDay: 2, usdPerMonth: 30, agentsUsd: 0.5 },
});

describe("grantFingerprint", () => {
  it("is stable, order-insensitive and ignores the workforce's name", () => {
    const first = base();
    const second = base();
    second.name = "renamed";
    second.agents.reverse();
    second.agents[0]!.tools.reverse();
    expect(grantFingerprint(first)).toBe(grantFingerprint(second));
    expect(grantFingerprint(first)).toMatch(/^[0-9a-f]{16}$/);
  });
  it("changes when any grant changes", () => {
    const wider = base();
    wider.agents[0]!.tools.push("external.crm.lead");
    expect(grantFingerprint(wider)).not.toBe(grantFingerprint(base()));
    const looser = base();
    looser.autonomy = "autonomous";
    expect(grantFingerprint(looser)).not.toBe(grantFingerprint(base()));
  });
});

describe("grantsOutsideApproval", () => {
  it("is empty for the same set and for a narrower one", () => {
    expect(grantsOutsideApproval(base(), base())).toEqual([]);
    const narrower = base();
    narrower.agents = narrower.agents.slice(0, 1);
    narrower.agents[0]!.tools = ["intel.sources.read"];
    narrower.agents[0]!.externalTools = [];
    narrower.externalActions = [];
    narrower.agents[0]!.budget = { usd: 0.1 };
    narrower.autonomy = "advisory";
    expect(grantsOutsideApproval(base(), narrower)).toEqual([]);
  });
  it("names a new agent, tool, wider autonomy, raised cap, new action, new source and a dropped always-approve", () => {
    const wider = base();
    wider.autonomy = "autonomous";
    wider.agents.push({ id: "new", role: "x", lead: false, executive: false, tools: [], externalTools: [], budget: {} });
    wider.agents[0]!.tools.push("external.crm.lead");
    wider.agents[0]!.budget = { usd: 5 };
    wider.externalActions.push({ tool: "external.crm.lead", agents: ["sales"], simulated: true, effect: "allowed" });
    wider.alwaysApprove = [];
    wider.sources.push({ id: "net", connector: "hacker-news", enabled: true, fixture: false });
    wider.ceiling.usdPerDay = 99;
    const reasons = grantsOutsideApproval(base(), wider).join("|");
    for (const part of ["autonomy autonomous", "agent new", "tool external.crm.lead", "usd budget", "external action external.crm.lead", "no longer always waits", "source net", "usdPerDay"]) {
      expect(reasons).toContain(part);
    }
  });
  it("treats a removed cap as wider", () => {
    const uncapped = base();
    uncapped.agents[0]!.budget = {};
    expect(grantsOutsideApproval(base(), uncapped).join()).toContain("usd budget");
  });
});

describe("approvalCovers / needsReapprovalDetail", () => {
  it("covers its own set, refuses a tampered approval, and words the refusal", () => {
    const approval = approveGrants(base(), "u1", new Date("2026-12-12T00:00:00Z"));
    expect(approvalCovers(approval, base())).toEqual({ ok: true });
    expect(approvalCovers({ ...approval, fingerprint: "0".repeat(16) }, base()).ok).toBe(false);
    const wider = base();
    wider.autonomy = "autonomous";
    const result = approvalCovers(approval, wider);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(needsReapprovalDetail(result.reasons)).toContain(GRANTS_NEEDS_REAPPROVAL_MESSAGE);
  });
  it("caps the reasons it lists", () => {
    expect(needsReapprovalDetail(["a", "b", "c", "d", "e"])).toContain("and 2 more");
  });
});

describe("parseRequestedGrants / parseGrantApproval", () => {
  it("round-trips a real set and drops unknown keys", () => {
    const raw = JSON.parse(JSON.stringify({ ...base(), extra: 1 }));
    const parsed = parseRequestedGrants(raw);
    expect(parsed).toEqual(base());
    expect(parsed).not.toHaveProperty("extra");
  });
  it("refuses a malformed set", () => {
    expect(parseRequestedGrants(null)).toBeNull();
    expect(parseRequestedGrants({ ...base(), autonomy: "reckless" })).toBeNull();
    expect(parseRequestedGrants({ ...base(), agents: [{ id: 1 }] })).toBeNull();
    expect(parseRequestedGrants({ ...base(), ceiling: { usdPerDay: -1 } })).toBeNull();
  });
  it("reads a stored approval back", () => {
    const approval = approveGrants(base(), "u1", new Date("2026-12-12T00:00:00Z"));
    expect(parseGrantApproval(JSON.parse(JSON.stringify(approval)))).toEqual(approval);
    expect(parseGrantApproval({ fingerprint: "x" })).toBeNull();
  });
});

describe("reviewUnattended", () => {
  const gate = (grants: RequestedGrants, activates = true) => ({
    grants,
    accept: vi.fn(),
    decline: vi.fn(),
    activated: async () => activates,
  });
  it("regression: a pre-approved scheduled run accepts its grants instead of failing", async () => {
    const approval = approveGrants(base(), "u1", new Date());
    const held = gate(base());
    expect(await reviewUnattended(held, approval)).toEqual({ status: "accepted" });
    expect(held.accept).toHaveBeenCalledOnce();
    expect(held.decline).not.toHaveBeenCalled();
  });
  it("regression: a run asking beyond the approved set fails with needs re-approval and declines the gate", async () => {
    const approval = approveGrants(base(), "u1", new Date());
    const wider = base();
    wider.agents[0]!.tools.push("external.crm.lead");
    const held = gate(wider);
    const result = await reviewUnattended(held, approval);
    expect(result.status).toBe("refused");
    if (result.status === "refused") expect(result.detail).toContain(GRANTS_NEEDS_REAPPROVAL_MESSAGE);
    expect(held.accept).not.toHaveBeenCalled();
    expect(held.decline).toHaveBeenCalledOnce();
  });
  it("refuses without an approval, and reports a failed activation", async () => {
    const held = gate(base());
    expect(await reviewUnattended(held, null)).toEqual({ status: "refused", detail: GRANTS_NOT_APPROVED_MESSAGE });
    expect(await reviewUnattended(gate(base(), false), approveGrants(base(), "u", new Date()))).toEqual({ status: "activation-failed" });
  });
});
