/**
 * The grant-review panel (AVR-16): before a workforce works, the world lists what it asks for — each agent with its
 * role, tools and budget; the autonomy mode; the external actions (simulated) and what the mode does with each; the
 * sources, fixtures labelled; the budget ceiling — and starts only after a person presses Accept. Decline means nothing
 * runs, and the panel says so.
 *
 * It draws a `GrantReviewPort` (structurally the agent-workforce `GrantGate`), so the VS Code launcher and the Studio
 * mount the same panel over the same gate. Text only through text nodes.
 */
import type { GrantDecision, RequestedGrants } from "@builderforce/agent-workforce";
import type { Dom } from "./dom.js";
import { autonomyLabel, formatLabel, type WorldLabels } from "./workforceLabels.js";

/** What the panel needs of the gate: the request, the answer so far, and the two ways to answer. */
export interface GrantReviewPort {
  readonly grants: RequestedGrants;
  state(): GrantDecision;
  /** True once accepted AND the host finished activating. Absent: an accepted gate is active. */
  active?(): boolean;
  /** Resolves once the gate settled for good (active, declined or failed): the view draws again then. Absent: nothing to wait for. */
  activated?(): Promise<boolean>;
  accept(): void;
  decline(): void;
  subscribe(listener: (state: GrantDecision) => void): () => void;
}

export interface GrantReview {
  element: HTMLElement;
  /** Show the gate's current answer. */
  update(): void;
}

export interface GrantReviewContext {
  dom: Dom;
  labels: WorldLabels;
  locale: string | undefined;
  usd(value: number): string;
  port: GrantReviewPort;
}

export function createGrantReview({ dom, labels, locale, usd, port }: GrantReviewContext): GrantReview {
  const { el, th } = dom;
  const g = labels.grants;
  const grants = port.grants;
  const networkSources = new Set(grants.networkSources ?? []);
  const fmt = (label: Parameters<typeof formatLabel>[0], values: Record<string, string | number>) => formatLabel(label, values, locale);

  const budgetOf = (budget: RequestedGrants["agents"][number]["budget"]): string => {
    const parts = [
      budget.tokens !== undefined && fmt(g.budgetTokens, { count: budget.tokens }),
      budget.usd !== undefined && usd(budget.usd),
      budget.steps !== undefined && fmt(g.budgetSteps, { count: budget.steps }),
    ].filter((part): part is string => typeof part === "string");
    return parts.length > 0 ? parts.join(" · ") : g.noBudget;
  };
  const effectLabel = { blocked: g.effectBlocked, approval: g.effectApproval, allowed: g.effectAllowed } as const;

  const agentsTable = el("table", "bfw-table bfw-grant-agents", [
    el("caption", "bfw-heading", [fmt(g.agentsHeading, { count: grants.agents.length })]),
    el("thead", undefined, [el("tr", undefined, [th(labels.columns.agent), th(labels.columns.role), th(g.tools), th(g.budget)])]),
    el("tbody", undefined, grants.agents.map((agent) =>
      el("tr", "bfw-grant-agent", [
        el("th", undefined, [agent.id], { scope: "row" }),
        el("td", undefined, [agent.role]),
        el("td", undefined, [agent.tools.length > 0 ? agent.tools.join(", ") : g.noTools]),
        el("td", undefined, [budgetOf(agent.budget)]),
      ]))),
  ]);

  const ceilings = [
    grants.ceiling.usdPerDay !== undefined && fmt(g.ceilingDay, { amount: usd(grants.ceiling.usdPerDay) }),
    grants.ceiling.usdPerMonth !== undefined && fmt(g.ceilingMonth, { amount: usd(grants.ceiling.usdPerMonth) }),
    grants.ceiling.agentsUsd !== undefined && fmt(g.ceilingAgents, { amount: usd(grants.ceiling.agentsUsd) }),
    grants.ceiling.agentsTokens !== undefined && fmt(g.ceilingTokens, { count: grants.ceiling.agentsTokens }),
  ].filter((line): line is string => typeof line === "string");

  const decided = el("p", "bfw-grant-decided", [], { role: "status" });
  const accept = el("button", "bfw-button bfw-primary bfw-grant-accept", [g.accept], { type: "button", "data-focus": "grant:accept" });
  const decline = el("button", "bfw-button bfw-grant-decline", [g.decline], { type: "button", "data-focus": "grant:decline" });
  const actions = el("div", "bfw-grant-actions", [accept, decline]);

  const element = el("section", "bfw-panel bfw-grants", [
    el("h3", "bfw-heading", [g.heading]),
    el("p", "bfw-grant-intro", [g.intro]),
    el("p", "bfw-grant-autonomy", [`${g.autonomyHeading} `, el("span", `bfw-badge bfw-autonomy-${grants.autonomy}`, [autonomyLabel(labels, grants.autonomy)])]),
    agentsTable,
    el("h4", "bfw-heading", [g.externalHeading]),
    el("ul", "bfw-grant-external", grants.externalActions.length === 0
      ? [el("li", "bfw-empty", [g.externalNone])]
      : grants.externalActions.map((action) =>
          el("li", "bfw-grant-action", [
            el("span", "bfw-source-id", [action.tool]),
            el("span", "bfw-pill", [g.externalSimulated]),
            el("span", "bfw-pill", [effectLabel[action.effect]]),
            el("span", "bfw-source-count", [action.agents.join(", ")]),
          ]))),
    grants.alwaysApprove.length > 0 && el("p", "bfw-grant-always", [fmt(g.alwaysApprove, { tools: grants.alwaysApprove.join(", ") })]),
    el("h4", "bfw-heading", [g.sourcesHeading]),
    el("ul", "bfw-grant-sources", grants.sources.length === 0
      ? [el("li", "bfw-empty", [g.sourcesNone])]
      : grants.sources.map((source) =>
          el("li", "bfw-source", [
            el("span", "bfw-source-id", [source.id]),
            el("span", "bfw-source-count", [source.connector]),
            source.fixture && el("span", "bfw-pill bfw-fixture", [labels.fixture]),
            // A source the manifest turned off reads nothing; an enabled one on a network host reaches out when the workforce runs.
            !source.enabled && el("span", "bfw-pill bfw-source-off", [g.sourceOff]),
            source.enabled && networkSources.has(source.id) && el("span", "bfw-pill bfw-source-live", [g.sourceLive]),
          ]))),
    el("h4", "bfw-heading", [g.ceilingHeading]),
    el("ul", "bfw-grant-ceiling", (ceilings.length > 0 ? ceilings : [g.ceilingNone]).map((line) => el("li", ceilings.length > 0 ? undefined : "bfw-empty", [line]))),
    actions,
    decided,
  ], { "aria-label": g.heading, tabindex: "-1" });

  accept.addEventListener("click", () => port.accept());
  decline.addEventListener("click", () => port.decline());

  function update(): void {
    const state = port.state();
    // The review stays on screen while it waits, after a decline and after a failed start (it says why nothing runs); an accepted one is gone.
    element.hidden = state === "accepted";
    actions.hidden = state !== "pending";
    decided.textContent = state === "pending" ? g.pending : state === "declined" ? g.declined : state === "failed" ? g.failed : g.accepted;
    decided.className = `bfw-grant-decided${state === "declined" || state === "failed" ? " bfw-grant-declined" : ""}`;
  }
  update();
  return { element, update };
}
