// @vitest-environment jsdom
/**
 * The Agent World: the state folded from a workforce's events, and the workforce controls — the dashboard,
 * approvals a person answers, the feed, the inspector — with every word from the labels and no markup from the stream.
 */
import { describe, expect, it, vi } from "vitest";
import type { WorkforceEvent, WorkforceEventBody } from "@builderforce/agent-workforce";
import { agentStateFromEvents } from "./runState.js";
import { createWorldStore, initialWorld, reduceWorld, worldCounts, type WorldEventSource } from "./state.js";
import { mountWorkforceControls } from "./workforceControls.js";
import { DEFAULT_WORLD_LABELS, formatLabel, resolveWorldLabels } from "./workforceLabels.js";
import { WORKFORCE_CONTROL_CSS } from "./workforceControlStyles.js";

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
  const source: WorldEventSource & { emit(body: WorkforceEventBody): WorkforceEvent } = {
    history: () => events,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(body) {
      const event = { ...body, seq: ++seq, ts: 1_765_000_000_000 + seq * 1000 } as WorkforceEvent;
      events.push(event);
      for (const listener of listeners) listener(event);
      return event;
    },
  };
  return source;
}

/** The POC's opening: three fixture sources read, an opportunity published, a lead waiting for approval. */
function opening(source: ReturnType<typeof stream>) {
  source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: ["executive", "content", "sales"] });
  source.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "Start the workforce on its objectives", by: "host" });
  source.emit({ type: "run.event", agentId: "executive", runId: "r1", kind: "tool.dispatched", step: 1, tool: "intel_sources_read", ok: true, tokens: 120, pricedMc: 500 });
  source.emit({ type: "source.read", sourceId: "hn", connector: "fixture", items: 1, fresh: 1, fixture: true, agentId: "executive" });
  source.emit({ type: "knowledge.updated", recordId: "k-1", agentId: "executive", kind: "opportunity", title: "Acme needs an agent platform", sources: 3 });
  source.emit({ type: "message.sent", from: "executive", to: ["content", "sales"], event: "opportunity.detected", eventId: "event-1", summary: "Acme is hiring" });
  source.emit({ type: "task.assigned", agentId: "sales", runId: "r2", task: "opportunity.detected: Acme is hiring", by: "executive", eventId: "event-1" });
  source.emit({ type: "approval.requested", approvalId: "approval-1", agentId: "sales", runId: "r2", tool: "external_crm_lead", summary: '<img src=x onerror="alert(1)"> {"company":"Acme"}' });
  source.emit({ type: "budget.updated", spentMc: 500, capMc: 100_000 });
}

describe("reduceWorld", () => {
  it("folds the stream into agents, messages, approvals, sources and spend", () => {
    const source = stream();
    opening(source);
    const state = source.history().reduce((world, event) => reduceWorld(world, event), initialWorld(ORG));
    expect(state).toMatchObject({ name: "Growth Workforce", running: true, knowledge: 1, spentMc: 500, capMc: 100_000, fixture: true });
    expect(state.agents.map((agent) => [agent.id, agent.state])).toEqual([["executive", "executing"], ["content", "idle"], ["sales", "waiting"]]);
    expect(state.agents[0]).toMatchObject({ tool: "intel_sources_read", tokens: 120, spentMc: 500, runs: 1 });
    expect(state.approvals).toEqual([expect.objectContaining({ id: "approval-1", agentId: "sales" })]);
    expect(state.sources).toEqual([{ id: "hn", items: 1, reads: 1, fixture: true }]);
    expect(worldCounts(state)).toMatchObject({ working: 1, idle: 1, waiting: 1 });
  });

  it("keeps a waiting agent waiting until the person answers, then settles it", () => {
    const source = stream();
    opening(source);
    source.emit({ type: "run.event", agentId: "sales", runId: "r2", kind: "turn.started", step: 2 });
    let state = source.history().reduce((world, event) => reduceWorld(world, event), initialWorld(ORG));
    expect(state.agents[2]!.state).toBe("waiting");
    source.emit({ type: "approval.resolved", approvalId: "approval-1", approved: true, by: "person" });
    source.emit({ type: "action.recorded", auditId: "audit-1", agentId: "sales", tool: "external.crm.lead", simulated: true, summary: "Lead: Acme", duplicate: false });
    source.emit({ type: "action.recorded", auditId: "audit-1", agentId: "sales", tool: "external.crm.lead", simulated: true, summary: "Lead: Acme", duplicate: true });
    source.emit({ type: "run.settled", agentId: "sales", runId: "r2", outcome: "finished", output: "Lead recorded." });
    state = source.history().reduce((world, event) => reduceWorld(world, event), initialWorld(ORG));
    expect(state.approvals).toEqual([]);
    expect(state.actions).toBe(1);
    expect(state.agents[2]).toMatchObject({ state: "idle", output: "Lead recorded.", actions: 1 });
    expect(state.agents[2]!.task).toBeUndefined();
  });

  it("builds the agents from the stream alone, and ignores a replayed event", () => {
    const source = stream();
    source.emit({ type: "agent.provisioned", agentId: "scout", role: "researcher", reason: "manifest" });
    const [event] = source.history();
    const once = reduceWorld(initialWorld(), event!);
    expect(once.agents.map((agent) => agent.id)).toEqual(["scout"]);
    expect(reduceWorld(once, event!)).toBe(once);
  });

  it("reads run states through the one shared table", () => {
    expect(agentStateFromEvents([{ kind: "run.started" }, { kind: "tool.dispatched" }])).toBe("executing");
    expect(agentStateFromEvents([{ kind: "run.finished", outcome: "paused" }])).toBe("waiting");
    expect(agentStateFromEvents([{ kind: "run.recovered" }, { kind: "context.packed" }])).toBe("recovering");
    expect(agentStateFromEvents([])).toBe("idle");
  });
});

describe("mountWorkforceControls", () => {
  function mount(actions = {}) {
    const source = stream();
    const store = createWorldStore(source, ORG);
    const parent = document.createElement("div");
    document.body.append(parent);
    const view = mountWorkforceControls(parent, { store, actions, locale: "en-US", schedule: (render) => render(), labels: { title: "Mundo", states: { waiting: "Esperando" } } });
    return { source, store, view, parent };
  }

  it("regression: a workforce controls panel exposes one named control per agent and no independent scene", () => {
    const { parent } = mount();
    expect([...parent.querySelectorAll("button[data-agent]")].map(button => button.getAttribute("data-agent"))).toEqual(["executive", "content", "sales"]);
    // A button's own icon is a drawing, not a scene.
    expect(parent.querySelector("svg:not(.bfw-icon), canvas")).toBeNull();
  });

  it("regression: every action button is an icon whose text stays its accessible name and tooltip", () => {
    const { source, parent } = mount({ approve: () => undefined, assign: () => undefined, kickoff: () => undefined });
    opening(source);
    const buttons = [...parent.querySelectorAll<HTMLButtonElement>("button.bfw-button")];
    const { start, approve, decline, inspectorClose, assign } = DEFAULT_WORLD_LABELS;
    expect(buttons.map((button) => button.textContent).sort()).toEqual([start, approve, decline, inspectorClose, assign].sort());
    for (const button of buttons) {
      expect(button.querySelector("svg.bfw-icon")?.getAttribute("aria-hidden")).toBe("true");
      expect(button.querySelector(".bfw-button-label")?.textContent).toBe(button.title);
    }
    // Pressing Enter in the task box still sends it.
    expect(parent.querySelector<HTMLButtonElement>(".bfw-assign button")!.type).toBe("submit");
  });

  it("renders the workforce table and feed from the stream, with the host's labels", () => {
    const { source, parent } = mount();
    opening(source);
    expect(parent.querySelector(".bfw-title")!.textContent).toBe("Mundo · Growth Workforce");
    expect(parent.querySelectorAll("button[data-agent]")).toHaveLength(3);
    expect(parent.querySelector('button[data-agent="sales"]')!.getAttribute("class")).toContain("bfw-state-waiting");
    expect(parent.querySelector('button[data-agent="sales"]')!.getAttribute("aria-label")).toBe("sales, Esperando");
    expect(parent.querySelectorAll(".bfw-feed-message-sent")).toHaveLength(1);
    expect(parent.querySelector(".bfw-status")!.textContent).toBe("1 working · 1 idle · 1 waiting · 0 failed");
    expect(parent.querySelector(".bfw-spend")!.textContent).toBe("Spent $0.005 of $1.00 today");
    expect(parent.querySelector(".bfw-notice-fixture")!.textContent).toBe(DEFAULT_WORLD_LABELS.fixtureNotice);
    expect([...parent.querySelectorAll("tbody tr")].map((row) => row.querySelector("th")!.textContent)).toEqual(["executive", "content", "sales"]);
    const feed = [...parent.querySelectorAll(".bfw-feed-item")].map((item) => item.lastChild!.textContent);
    expect(feed[0]).toBe("sales asks to run external_crm_lead");
    expect(feed).toContain("executive → content, sales: opportunity.detected");
    expect(feed).toContain("hn: 1 new items (fixture)");
  });

  it("shows stream text as text, never as markup", () => {
    const { source, parent } = mount();
    opening(source);
    expect(parent.querySelector(".bfw-approval-summary")!.textContent).toContain("<img src=x");
    expect(parent.querySelector("img")).toBeNull();
  });

  it("sends a person's answer to an approval, and an assignment from the inspector", () => {
    const approve = vi.fn();
    const assign = vi.fn();
    const { source, parent, view } = mount({ approve, assign });
    opening(source);
    parent.querySelector<HTMLButtonElement>(".bfw-decline")!.click();
    expect(approve).toHaveBeenCalledWith("approval-1", false);

    parent.querySelector<HTMLButtonElement>('button[data-agent="content"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const inspector = parent.querySelector<HTMLElement>(".bfw-inspector")!;
    expect(inspector.hidden).toBe(false);
    expect(inspector.querySelector(".bfw-inspector-title")!.textContent).toBe("content");
    const input = inspector.querySelector<HTMLInputElement>("input")!;
    expect(input.placeholder).toBe("Give content a task…");
    input.value = "  Draft a post about Acme  ";
    inspector.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(assign).toHaveBeenCalledWith("content", "Draft a post about Acme");

    // The approval resolved elsewhere: the list empties, the inspector stays on its agent.
    source.emit({ type: "approval.resolved", approvalId: "approval-1", approved: true, by: "person" });
    expect(parent.querySelector(".bfw-approvals")!.textContent).toBe(DEFAULT_WORLD_LABELS.approvalsEmpty);
    expect(inspector.hidden).toBe(false);
    parent.querySelector<HTMLElement>(".bfw")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(inspector.hidden).toBe(true);
    view.destroy();
    expect(parent.children).toHaveLength(0);
  });

  it("keeps keyboard focus on the same control across a redraw", () => {
    const { source, parent } = mount({ approve: () => undefined });
    opening(source);
    parent.querySelector<HTMLButtonElement>(".bfw-approve")!.focus();
    source.emit({ type: "run.event", agentId: "executive", runId: "r1", kind: "turn.started", step: 3 });
    expect(document.activeElement?.getAttribute("data-focus")).toBe("approve:approval-1");
  });

  it("offers the start button until anything ran", () => {
    const kickoff = vi.fn();
    const { source, parent } = mount({ kickoff });
    source.emit({ type: "workforce.started", name: "Growth Workforce", autonomy: "supervised", agents: [] });
    const start = parent.querySelector<HTMLButtonElement>(".bfw-start")!;
    expect(start.hidden).toBe(false);
    expect(start.textContent).toBe(DEFAULT_WORLD_LABELS.start);
    start.click();
    expect(kickoff).toHaveBeenCalledOnce();
    source.emit({ type: "task.assigned", agentId: "executive", runId: "r1", task: "Start", by: "host" });
    expect(start.hidden).toBe(true);
  });

  it("offers no answer buttons and no task box when the host gives no actions", () => {
    const { source, parent } = mount();
    opening(source);
    expect(parent.querySelector(".bfw-approve")).toBeNull();
    expect(parent.querySelector(".bfw-assign")).toBeNull();
    expect(parent.querySelector(".bfw-start")).toBeNull();
  });
});

describe("labels and styles", () => {
  it("fills placeholders and lays a host's labels over the defaults", () => {
    expect(formatLabel("{a} and {b} and {c}", { a: 1, b: "two" })).toBe("1 and two and {c}");
    const labels = resolveWorldLabels({ feed: { finished: "{agent} fertig" } });
    expect(labels.feed.finished).toBe("{agent} fertig");
    expect(labels.feed.failed).toBe(DEFAULT_WORLD_LABELS.feed.failed);
  });

  it("regression: an action button's text is hidden visually until hover or keyboard focus, never removed", () => {
    const hidden = WORKFORCE_CONTROL_CSS.split("\n").find((line) => line.includes("> .bfw-button-label"))!;
    expect(hidden).toContain(".bfw-button:not(:hover, :focus-visible) > .bfw-button-label");
    expect(hidden).toContain("clip-path: inset(50%)");
    expect(hidden).not.toContain("display: none");
  });

  it("regression: a touch screen, which has no hover, shows every action's text, and its rows wrap instead of overflowing", () => {
    const hides = WORKFORCE_CONTROL_CSS.indexOf("> .bfw-button-label {");
    const at = WORKFORCE_CONTROL_CSS.indexOf("@media (hover: none) {");
    // The same selector as the rule that hides the text, and after it: that is what makes it win.
    expect(at).toBeGreaterThan(hides);
    const touch = WORKFORCE_CONTROL_CSS.slice(at, WORKFORCE_CONTROL_CSS.indexOf("\n}", at));
    expect(touch).toMatch(/\.bfw-button:not\(:hover, :focus-visible\) > \.bfw-button-label \{[^}]*position: static;[^}]*width: auto;[^}]*clip-path: none;[^}]*white-space: normal;/);
    expect(touch).toMatch(/\.bfw-button \{[^}]*max-width: 100%;[^}]*white-space: normal;/);
    expect(touch).toMatch(/\.bfw-approval-actions, \.bfw-assign \{ flex-wrap: wrap; \}/);
  });

  it("styles every class the view uses", () => {
    for (const name of ["bfw-panel", "bfw-link", "bfw-approval", "bfw-feed", "bfw-table", "bfw-inspector", "bfw-notice-fixture", "bfw-feed-item"]) expect(WORKFORCE_CONTROL_CSS).toContain(`.${name}`);
  });
});
