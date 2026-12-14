// @vitest-environment jsdom
/**
 * The grant-review panel's honesty: what each source is (off, a live network read, a fixture), the agents' token ceiling,
 * a failed activation said out loud, the start button waiting for the workforce to be ACTIVE (not merely accepted), and
 * focus moving on when the review closes.
 */
import { describe, expect, it, vi } from "vitest";
import type { GrantDecision, RequestedGrants, WorkforceEvent } from "@builderforce/agent-workforce";
import type { GrantReviewPort } from "./grantReview.js";
import { autonomyLabel, DEFAULT_WORLD_LABELS } from "./workforceLabels.js";
import { createWorldStore, type WorldEventSource } from "./state.js";
import { mountWorkforceControls as mountAgentWorld } from "./workforceControls.js";

const ORG = {
  name: "Growth Workforce",
  autonomy: "supervised" as const,
  budget: { usdPerDay: 1 },
  departments: [],
  agents: [{ id: "executive", role: "supervisor", tools: [], triggers: [], lead: false, executive: true }],
};

const GRANTS: RequestedGrants = {
  name: "Growth Workforce",
  autonomy: "supervised",
  agents: [{ id: "executive", role: "supervisor", lead: false, executive: true, tools: [], externalTools: [], budget: {} }],
  externalActions: [],
  alwaysApprove: [],
  sources: [
    { id: "hn", connector: "hacker-news", enabled: true, fixture: false },
    { id: "news", connector: "hacker-news", enabled: false, fixture: false },
    { id: "demo", connector: "fixture", enabled: true, fixture: true },
  ],
  networkSources: ["hn"],
  ceiling: { usdPerDay: 1, agentsUsd: 0.5, agentsTokens: 20_000 },
};

/** A gate the test drives: accepted is not active until `activate()`. */
function gate(initial: GrantDecision = "pending") {
  let state = initial;
  let active = false;
  const listeners = new Set<(state: GrantDecision) => void>();
  let settle!: (value: boolean) => void;
  const done = new Promise<boolean>((resolve) => (settle = resolve));
  const set = (next: GrantDecision) => {
    state = next;
    for (const listener of listeners) listener(state);
  };
  const port: GrantReviewPort = {
    grants: GRANTS,
    state: () => state,
    active: () => active,
    activated: () => done,
    accept: vi.fn(() => set("accepted")),
    decline: vi.fn(() => set("declined")),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    port,
    activate() {
      active = true;
      settle(true);
    },
    fail() {
      set("failed");
      settle(false);
    },
  };
}

function mount(port: GrantReviewPort) {
  const listeners = new Set<(event: WorkforceEvent) => void>();
  const started = { type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: ["executive"], seq: 1, ts: 1 } as WorkforceEvent;
  const source: WorldEventSource = { history: () => [started], subscribe: (listener) => (listeners.add(listener), () => listeners.delete(listener)) };
  const store = createWorldStore(source, ORG);
  const parent = document.createElement("div");
  document.body.append(parent);
  mountAgentWorld(parent, { store, actions: { kickoff: vi.fn() }, locale: "en-US", schedule: (render) => render(), grantReview: port });
  return parent;
}

describe("the grant panel", () => {
  it("regression: marks a disabled source and a live network read, and lists the agents' token ceiling", () => {
    const parent = mount(gate().port);
    const rows = [...parent.querySelectorAll(".bfw-grant-sources .bfw-source")];
    const g = DEFAULT_WORLD_LABELS.grants;
    expect(rows[0]!.textContent).toContain(g.sourceLive);
    expect(rows[0]!.textContent).not.toContain(g.sourceOff);
    expect(rows[1]!.textContent).toContain(g.sourceOff);
    expect(rows[1]!.textContent).not.toContain(g.sourceLive);
    expect(rows[2]!.textContent).toContain(DEFAULT_WORLD_LABELS.fixture);
    expect(rows[2]!.textContent).not.toContain(g.sourceLive);
    expect(parent.querySelector(".bfw-grant-ceiling")!.textContent).toContain("20,000 tokens");
  });

  it("regression: the autonomy heading carries its own colon, and the badge uses the shared autonomy label", () => {
    const parent = mount(gate().port);
    const line = parent.querySelector(".bfw-grant-autonomy")!;
    expect(line.textContent).toBe(`${DEFAULT_WORLD_LABELS.grants.autonomyHeading} ${DEFAULT_WORLD_LABELS.autonomy.supervised}`);
    expect(DEFAULT_WORLD_LABELS.grants.autonomyHeading.endsWith(":")).toBe(true);
    expect(autonomyLabel(DEFAULT_WORLD_LABELS, "supervised")).toBe(DEFAULT_WORLD_LABELS.autonomy.supervised);
    expect(autonomyLabel(DEFAULT_WORLD_LABELS, "mystery")).toBe("mystery");
  });

  it("regression: accepted is not active: the start button waits for the host to finish activating, then focus moves onto it", async () => {
    const driven = gate();
    const parent = mount(driven.port);
    const accept = parent.querySelector<HTMLButtonElement>(".bfw-grant-accept")!;
    accept.focus();
    accept.click();
    expect(parent.querySelector<HTMLElement>(".bfw-grants")!.hidden).toBe(true);
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(true);
    driven.activate();
    await vi.waitFor(() => expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(false));
    expect(document.activeElement).toBe(parent.querySelector(".bfw-start"));
  });

  it("regression: a failed activation is said out loud, keeps the review on screen and never opens the start button", async () => {
    const driven = gate();
    const parent = mount(driven.port);
    parent.querySelector<HTMLButtonElement>(".bfw-grant-accept")!.click();
    driven.fail();
    await vi.waitFor(() => expect(parent.querySelector(".bfw-grant-decided")!.textContent).toBe(DEFAULT_WORLD_LABELS.grants.failed));
    expect(parent.querySelector<HTMLElement>(".bfw-grants")!.hidden).toBe(false);
    expect(parent.querySelector<HTMLElement>(".bfw-grant-actions")!.hidden).toBe(true);
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(true);
    expect(parent.querySelector(".bfw-grant-decided")!.className).toContain("bfw-grant-declined");
  });

  it("uses one shared column-header cell: every header is a scope=col th", () => {
    const parent = mount(gate().port);
    const headers = [...parent.querySelectorAll("thead th")];
    expect(headers.length).toBeGreaterThan(4);
    for (const header of headers) expect(header.getAttribute("scope")).toBe("col");
  });
});
