// @vitest-environment jsdom
/**
 * The Agent World's accessibility and safety rules: the grant review before activation (AVR-16), keyboard use and
 * reduced motion (AVR-17), events scoped to their own workforce and session, and labels with plural forms.
 */
import { describe, expect, it, vi } from "vitest";
import type { GrantDecision, RequestedGrants, WorkforceEvent, WorkforceEventBody } from "@builderforce/agent-workforce";
import { createWorldStore, initialWorld, reduceWorld, type WorldEventSource } from "./state.js";
import { mountWorkforceControls } from "./workforceControls.js";
import { DEFAULT_WORLD_LABELS, formatLabel, pickLabel, resolveWorldLabels } from "./workforceLabels.js";
import { nextAgentIndex } from "./keyboard.js";
import { WORKFORCE_CONTROL_CSS } from "./workforceControlStyles.js";
import type { GrantReviewPort } from "./grantReview.js";

const ORG = {
  name: "Growth Workforce",
  autonomy: "supervised" as const,
  budget: { usdPerDay: 1 },
  departments: [{ id: "growth", label: "Growth", lead: "content", agents: ["content", "sales"] }],
  agents: [
    { id: "executive", role: "supervisor", tools: [], triggers: [], lead: false, executive: true },
    { id: "content", role: "writer", tools: [], triggers: [], department: "growth", lead: true, executive: false },
    { id: "sales", role: "sales", tools: [], triggers: [], department: "growth", lead: false, executive: false },
  ],
};

function stream() {
  let seq = 0;
  const events: WorkforceEvent[] = [];
  const listeners = new Set<(event: WorkforceEvent) => void>();
  const source: WorldEventSource & { emit(body: WorkforceEventBody, extra?: Record<string, unknown>): WorkforceEvent } = {
    history: () => events,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(body, extra = {}) {
      const event = { ...body, ...extra, seq: ++seq, ts: 1_765_000_000_000 + seq * 1000, ...(extra.ts !== undefined ? { ts: extra.ts } : {}) } as WorkforceEvent;
      events.push(event);
      for (const listener of listeners) listener(event);
      return event;
    },
  };
  return source;
}

const GRANTS: RequestedGrants = {
  name: "Growth Workforce",
  autonomy: "supervised",
  agents: [
    { id: "executive", role: "supervisor", lead: false, executive: true, tools: ["intel.sources.read"], externalTools: [], budget: { tokens: 20000, usd: 0.5, steps: 12 } },
    { id: "sales", role: "sales", lead: false, executive: false, tools: ["external.crm.lead"], externalTools: ["external.crm.lead"], budget: {} },
  ],
  externalActions: [{ tool: "external.crm.lead", agents: ["sales"], simulated: true, effect: "approval" }],
  alwaysApprove: [],
  sources: [{ id: "hn", connector: "fixture", enabled: true, fixture: true }],
  ceiling: { usdPerDay: 1, agentsUsd: 0.5 },
};

function fakeGate(initial: GrantDecision = "pending") {
  let state = initial;
  const listeners = new Set<(state: GrantDecision) => void>();
  const set = (next: GrantDecision) => {
    state = next;
    for (const listener of listeners) listener(state);
  };
  const port: GrantReviewPort = {
    grants: GRANTS,
    state: () => state,
    accept: vi.fn(() => set("accepted")),
    decline: vi.fn(() => set("declined")),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return port;
}

function mount(options: { actions?: Parameters<typeof mountWorkforceControls>[1]["actions"]; grantReview?: GrantReviewPort; locale?: string } = {}) {
  const source = stream();
  const store = createWorldStore(source, ORG);
  const parent = document.createElement("div");
  document.body.append(parent);
  const view = mountWorkforceControls(parent, { store, actions: options.actions ?? {}, locale: options.locale ?? "en-US", schedule: (render) => render(), ...(options.grantReview ? { grantReview: options.grantReview } : {}) });
  return { source, store, view, parent };
}

describe("grant review before activation", () => {
  it("lists what the workforce asks for and keeps the start button and task box shut until Accept", () => {
    const kickoff = vi.fn();
    const gate = fakeGate();
    const { source, parent } = mount({ actions: { kickoff, assign: vi.fn() }, grantReview: gate });
    source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] });
    const review = parent.querySelector<HTMLElement>(".bfw-grants")!;
    expect(review.hidden).toBe(false);
    expect(review.textContent).toContain(DEFAULT_WORLD_LABELS.grants.heading);
    expect([...review.querySelectorAll(".bfw-grant-agent")].map((row) => row.querySelector("th")!.textContent)).toEqual(["executive", "sales"]);
    expect(review.querySelector(".bfw-grant-agent")!.textContent).toContain("20,000 tokens");
    expect(review.querySelector(".bfw-grant-agent")!.textContent).toContain("12 steps");
    expect(review.querySelector(".bfw-grant-action")!.textContent).toContain("external.crm.lead");
    expect(review.querySelector(".bfw-grant-action")!.textContent).toContain(DEFAULT_WORLD_LABELS.grants.effectApproval);
    expect(review.querySelector(".bfw-grant-sources .bfw-fixture")!.textContent).toBe(DEFAULT_WORLD_LABELS.fixture);
    expect(review.querySelector(".bfw-grant-ceiling")!.textContent).toContain("$1.00 per day");
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(true);
    expect(parent.querySelector<HTMLElement>(".bfw-assign")!.hidden).toBe(true);
    expect(kickoff).not.toHaveBeenCalled();
  });

  it("opens the start button and hides the review once a person accepts", () => {
    const gate = fakeGate();
    const { source, parent } = mount({ actions: { kickoff: vi.fn() }, grantReview: gate });
    source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] });
    parent.querySelector<HTMLButtonElement>(".bfw-grant-accept")!.click();
    expect(gate.accept).toHaveBeenCalledOnce();
    expect(parent.querySelector<HTMLElement>(".bfw-grants")!.hidden).toBe(true);
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(false);
    expect(parent.querySelector<HTMLElement>(".bfw-assign")).toBeNull();
  });

  it("regression: Decline says nothing was started and never opens the start button", () => {
    const gate = fakeGate();
    const { source, parent } = mount({ actions: { kickoff: vi.fn() }, grantReview: gate });
    source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] });
    parent.querySelector<HTMLButtonElement>(".bfw-grant-decline")!.click();
    expect(gate.decline).toHaveBeenCalledOnce();
    const decided = parent.querySelector(".bfw-grant-decided")!;
    expect(decided.textContent).toBe(DEFAULT_WORLD_LABELS.grants.declined);
    expect(decided.getAttribute("role")).toBe("status");
    expect(parent.querySelector<HTMLElement>(".bfw-grant-actions")!.hidden).toBe(true);
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(true);
  });

  it("regression: a world without a review behaves as before (start offered at once)", () => {
    const { source, parent } = mount({ actions: { kickoff: vi.fn() } });
    source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] });
    expect(parent.querySelector(".bfw-grants")).toBeNull();
    expect(parent.querySelector<HTMLElement>(".bfw-start")!.hidden).toBe(false);
  });
});

describe("keyboard use", () => {
  it("makes every agent, approval button and list link reachable and labelled", () => {
    const { source, parent } = mount({ actions: { approve: vi.fn() } });
    source.emit({ type: "approval.requested", approvalId: "a1", agentId: "sales", tool: "external_crm_lead", summary: "Lead" });
    const agents = [...parent.querySelectorAll<HTMLButtonElement>("button[data-agent]")];
    expect(agents).toHaveLength(3);
    for (const agent of agents) {
      expect(agent.tabIndex).toBe(0);
      expect(agent.tagName).toBe("BUTTON");
      expect(agent.getAttribute("aria-label")).toBeTruthy();
    }
    for (const button of parent.querySelectorAll<HTMLButtonElement>("button")) expect(button.disabled || button.tabIndex >= 0).toBe(true);
    expect(parent.querySelectorAll(".bfw-approve, .bfw-decline")).toHaveLength(2);
    expect(parent.querySelectorAll(".bfw-link").length).toBe(3);
    expect(parent.querySelector(".bfw-hint")!.textContent).toBe(DEFAULT_WORLD_LABELS.keyboardHint);
    expect(parent.querySelector(".bfw-table[aria-describedby]")!.getAttribute("aria-describedby")).toBe(parent.querySelector(".bfw-hint")!.id);
  });

  it("opens an agent with Enter and Space, and closes the inspector with Escape back onto the agent", () => {
    const { parent } = mount();
    const content = () => parent.querySelector<HTMLButtonElement>('button[data-agent="content"]')!;
    content().focus();
    content().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const inspector = parent.querySelector<HTMLElement>(".bfw-inspector")!;
    expect(inspector.hidden).toBe(false);
    expect(inspector.querySelector(".bfw-inspector-title")!.textContent).toBe("content");
    content().dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(inspector.hidden).toBe(true);
    content().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(inspector.hidden).toBe(false);
    parent.querySelector<HTMLElement>(".bfw-inspector-title")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(inspector.hidden).toBe(true);
    expect(document.activeElement?.getAttribute("data-agent")).toBe("content");
  });

  it("moves between agents with the arrow keys, wrapping at the ends", () => {
    const { parent } = mount();
    const agent = (id: string) => parent.querySelector<HTMLButtonElement>(`button[data-agent="${id}"]`)!;
    agent("executive").focus();
    agent("executive").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-agent")).toBe("content");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-agent")).toBe("sales");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-agent")).toBe("executive");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(document.activeElement?.getAttribute("data-agent")).toBe("sales");
    expect(nextAgentIndex("Home", 2, 3)).toBe(0);
    expect(nextAgentIndex("End", 0, 3)).toBe(2);
    expect(nextAgentIndex("x", 0, 3)).toBeUndefined();
    expect(nextAgentIndex("ArrowRight", 0, 0)).toBeUndefined();
  });

  it("speaks a state change and the approvals waiting in a polite live region, not the first draw", () => {
    const { source, parent } = mount({ actions: { approve: vi.fn() } });
    const live = parent.querySelector(".bfw-announce")!;
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.textContent).toBe("");
    source.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "Start", by: "host" });
    expect(live.textContent).toBe(`executive: ${DEFAULT_WORLD_LABELS.states.thinking}`);
    source.emit({ type: "approval.requested", approvalId: "a1", agentId: "sales", tool: "t", summary: "s" });
    expect(live.textContent).toContain("1 approval waiting for you");
    expect(parent.querySelector(".bfw-status")!.getAttribute("aria-live")).toBe("polite");
  });

  it("styles a visible focus ring from theme tokens and turns animation and transitions off for reduced motion", () => {
    expect(WORKFORCE_CONTROL_CSS).toContain(".bfw-link:focus-visible");
    expect(WORKFORCE_CONTROL_CSS).toContain(".bfw-button:focus-visible");
    expect(WORKFORCE_CONTROL_CSS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^@]*animation: none !important;[^@]*transition: none !important/);
    const focusRules = WORKFORCE_CONTROL_CSS.split("\n").filter((line) => line.includes(":focus-visible"));
    for (const rule of focusRules) expect(rule).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
});

describe("event scoping", () => {
  const start = (source: ReturnType<typeof stream>, extra: Record<string, unknown> = {}) => source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] }, extra);

  it("regression: ignores an event of another workforce or another session", () => {
    const source = stream();
    const store = createWorldStore(source, ORG, { workforceId: "wf-1", sessionId: "s-1" });
    source.emit({ type: "task.assigned", agentId: "executive", runId: "r", task: "Other tenant", by: "host" }, { workforceId: "wf-2", sessionId: "s-1" });
    source.emit({ type: "task.assigned", agentId: "content", runId: "r", task: "Earlier session", by: "host" }, { workforceId: "wf-1", sessionId: "s-0" });
    expect(store.get().agents.map((agent) => agent.state)).toEqual(["idle", "idle", "idle"]);
    expect(store.get().seq).toBe(0);
    source.emit({ type: "task.assigned", agentId: "sales", runId: "r", task: "Mine", by: "host" }, { workforceId: "wf-1", sessionId: "s-1" });
    expect(store.get().agents[2]).toMatchObject({ state: "thinking", task: "Mine" });
  });

  it("takes untagged events from the in-page workforce, and drops them when the scope is strict", () => {
    const lenient = createWorldStore(stream(), ORG, { workforceId: "wf-1" });
    expect(lenient.get().running).toBe(false);
    const source = stream();
    const open = createWorldStore(source, ORG, { workforceId: "wf-1" });
    start(source);
    expect(open.get().running).toBe(true);
    const other = stream();
    const strict = createWorldStore(other, ORG, { workforceId: "wf-1", strict: true });
    start(other);
    expect(strict.get().running).toBe(false);
    start(other, { workforceId: "wf-1" });
    expect(strict.get().running).toBe(true);
  });

  it("regression: a clock that steps backwards does not make an agent's newer event stale (order is (stream, seq), never ts)", () => {
    const source = stream();
    const store = createWorldStore(source, ORG);
    source.emit({ type: "task.assigned", agentId: "sales", runId: "r1", task: "Newer", by: "host" }, { ts: 1_765_000_100_000 });
    // The wall clock went backwards (NTP, a sleeping laptop): the next event by seq is still the newer one.
    source.emit({ type: "run.settled", agentId: "sales", runId: "r1", outcome: "failed", error: "late" }, { ts: 1_765_000_050_000 });
    expect(store.get().agents[2]).toMatchObject({ state: "failed" });
    // A replay of an event the stream already folded (same seq) still changes nothing.
    const replay = store.get();
    expect(reduceWorld(replay, source.history()[0]!)).toBe(replay);
  });

  it("keeps the reducer pure: a stale or foreign event returns the same state object", () => {
    const state = initialWorld(ORG);
    const foreign = { type: "workforce.started", name: "x", autonomy: "supervised", agents: [], seq: 1, ts: 1, workforceId: "other" } as unknown as WorkforceEvent;
    expect(reduceWorld(state, foreign, { workforceId: "mine" })).toBe(state);
  });
});

describe("plural labels", () => {
  it("regression: picks the one form for 1 and the other form for the rest, by the locale's rules", () => {
    const label = { one: "{count} record", other: "{count} records" };
    expect(formatLabel(label, { count: 1 }, "en")).toBe("1 record");
    expect(formatLabel(label, { count: 2 }, "en")).toBe("2 records");
    expect(formatLabel(label, { count: 0 }, "en")).toBe("0 records");
    expect(formatLabel(label, { count: 1500 }, "en")).toBe("1,500 records");
    // French counts 0 and 1 as singular; Russian has `few` and `many`.
    expect(pickLabel(label, { count: 0 }, "fr")).toBe("{count} record");
    const ru = { one: "{count} задача", few: "{count} задачи", many: "{count} задач", other: "{count} задачи" };
    expect(pickLabel(ru, { count: 3 }, "ru")).toBe("{count} задачи");
    expect(pickLabel(ru, { count: 5 }, "ru")).toBe("{count} задач");
    expect(pickLabel(ru, { count: 21 }, "ru")).toBe("{count} задача");
  });

  it("keeps a plain string label as it was, and falls back to `other` without a count or a form", () => {
    expect(formatLabel("{a} and {b}", { a: 1, b: "two" })).toBe("1 and two");
    expect(formatLabel({ one: "x", other: "{n} y" }, { n: 3 }, "en")).toBe("3 y");
    expect(pickLabel({ one: "x", other: "y" }, { count: 2 }, "en-nonsense-locale-!")).toBe("y");
  });

  it("draws the tallies in the right form and lets a host override a plural label", () => {
    const { source, parent } = mount();
    expect(parent.querySelector(".bfw-tallies")!.textContent).toBe("0 knowledge records · 0 simulated actions");
    source.emit({ type: "knowledge.updated", recordId: "k1", agentId: "executive", kind: "x", title: "t", sources: 1 });
    expect(parent.querySelector(".bfw-tallies")!.textContent).toBe("1 knowledge record · 0 simulated actions");
    const labels = resolveWorldLabels({ knowledgeCount: { one: "{count} Eintrag", other: "{count} Einträge" } });
    expect(formatLabel(labels.knowledgeCount, { count: 2 }, "de")).toBe("2 Einträge");
    expect(labels.actionsCount).toEqual(DEFAULT_WORLD_LABELS.actionsCount);
  });

  it("pluralizes the recovered feed line and the source counts", () => {
    const { source, parent } = mount();
    source.emit({ type: "runtime.recovered", runs: 2, redispatched: ["sales"] });
    source.emit({ type: "source.read", sourceId: "hn", connector: "fixture", items: 1, fresh: 1, fixture: true });
    expect(parent.querySelector(".bfw-feed")!.textContent).toContain("Recovered from a checkpoint; 1 task resumed");
    expect(parent.querySelector(".bfw-source-count")!.textContent).toBe("1 item · 1 read");
  });

  it("gives every grant-review label and the keyboard hint a default", () => {
    for (const [key, value] of Object.entries(DEFAULT_WORLD_LABELS.grants)) expect(value, key).toBeTruthy();
    expect(DEFAULT_WORLD_LABELS.keyboardHint).toBeTruthy();
  });
});
