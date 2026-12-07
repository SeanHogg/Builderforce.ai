/**
 * The Agent World view: the office (an isometric drawing of the workforce, each agent at its desk in its department's
 * room, coloured by what its run is doing, messages arcing between them), the dashboard (every agent in a table, the
 * sources, the tallies), the approvals waiting for a person, the activity feed, and an inspector for one agent.
 *
 * Framework-free DOM, so the launcher page (no framework, a strict CSP) and the web app's Canvas (React, through a ref)
 * mount the same component. Every word comes from `WorldLabels`; every text node is set with `textContent`, never parsed
 * as markup — summaries rest on untrusted source content. Styles are `WORLD_CSS`, which the host links (`styles.ts`).
 */
import { millicentsToUsd } from "@builderforce/spend-contract";
import { arcPath, layoutOffice, pointsAttr, type Point } from "./geometry.js";
import { formatLabel, resolveWorldLabels, type DeepPartial, type WorldLabels } from "./labels.js";
import { ATTENTION_STATES } from "./runState.js";
import { worldCounts, type WorldAgent, type WorldState, type WorldStore } from "./state.js";
import type { WorkforceEvent } from "@builderforce/agent-workforce";

const SVG = "http://www.w3.org/2000/svg";

export interface AgentWorldActions {
  /** A person's answer to an approval. */
  approve?(approvalId: string, approved: boolean): void;
  /** A person gives an agent a task. Absent: the inspector shows no task box. */
  assign?(agentId: string, task: string): void;
  /** A person starts the workforce on its objectives. Absent: no start button. */
  kickoff?(): void;
}

export interface AgentWorldOptions {
  store: Pick<WorldStore, "get" | "subscribe">;
  labels?: DeepPartial<WorldLabels>;
  actions?: AgentWorldActions;
  /** For numbers and money. Default: the document's language. */
  locale?: string;
  /** When a render runs after a change. Default: the next animation frame. */
  schedule?: (render: () => void) => void;
}

export interface AgentWorldView {
  /** The view's root, already in `parent`. */
  element: HTMLElement;
  /** Draw now (a test, or a host that just became visible). */
  render(): void;
  select(agentId: string | undefined): void;
  destroy(): void;
}

type Children = Array<Node | string | false | undefined>;

export function mountAgentWorld(parent: HTMLElement, options: AgentWorldOptions): AgentWorldView {
  const doc = parent.ownerDocument;
  const labels = resolveWorldLabels(options.labels);
  const locale = options.locale ?? (doc.documentElement.lang || undefined);
  const number = new Intl.NumberFormat(locale);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const usd = (mc: number) => money.format(millicentsToUsd(mc));
  const schedule = options.schedule ?? ((render: () => void) => void (doc.defaultView?.requestAnimationFrame ?? setTimeout)(() => render()));

  // ── Element helpers: text only through textContent ─────────────────────────────
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, children: Children = [], attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    for (const child of children) if (child !== false && child !== undefined) node.append(typeof child === "string" ? doc.createTextNode(child) : child);
    return node;
  }
  function svg(tag: string, attrs: Record<string, string | number> = {}, children: Children = []): SVGElement {
    const node = doc.createElementNS(SVG, tag) as SVGElement;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    for (const child of children) if (child !== false && child !== undefined) node.append(typeof child === "string" ? doc.createTextNode(child) : child);
    return node;
  }

  // ── The skeleton, built once ───────────────────────────────────────────────────
  const title = el("h2", "bfw-title");
  const autonomy = el("span", "bfw-badge");
  const status = el("span", "bfw-status", [], { role: "status", "aria-live": "polite" });
  const spend = el("span", "bfw-spend");
  const startButton = el("button", "bfw-button bfw-primary bfw-start", [labels.start], { type: "button", "data-focus": "start", hidden: "" });
  const notices = el("div", "bfw-notices");
  const office = el("div", "bfw-office");
  const approvalsList = el("ul", "bfw-approvals");
  const feedList = el("ol", "bfw-feed");
  const tableBody = el("tbody");
  const sourcesList = el("ul", "bfw-sources");
  const tallies = el("p", "bfw-tallies");
  const inspectorBody = el("dl", "bfw-inspector-facts");
  const inspectorTitle = el("h3", "bfw-inspector-title");
  const closeButton = el("button", "bfw-button bfw-close", [labels.inspectorClose], { type: "button" });
  const taskInput = el("input", "bfw-input", [], { type: "text", "aria-label": labels.assign });
  const assignButton = el("button", "bfw-button", [labels.assign], { type: "submit" });
  const assignForm = el("form", "bfw-assign", [taskInput, assignButton]);
  const inspector = el("aside", "bfw-inspector", [el("div", "bfw-inspector-head", [inspectorTitle, closeButton]), inspectorBody, options.actions?.assign ? assignForm : undefined], { hidden: "" });

  const heading = (text: string) => el("h3", "bfw-heading", [text]);
  const th = (text: string) => el("th", undefined, [text], { scope: "col" });
  const c = labels.columns;
  const root = el("section", "bfw", [
    el("header", "bfw-head", [title, autonomy, status, spend, options.actions?.kickoff ? startButton : undefined]),
    notices,
    el("div", "bfw-main", [
      office,
      el("div", "bfw-side", [
        el("section", "bfw-panel", [heading(labels.approvalsHeading), approvalsList]),
        el("section", "bfw-panel bfw-panel-feed", [heading(labels.activityHeading), feedList]),
      ]),
    ]),
    el("div", "bfw-lower", [
      el("section", "bfw-panel bfw-panel-agents", [heading(labels.agentsHeading), el("table", "bfw-table", [el("thead", undefined, [el("tr", undefined, [th(c.agent), th(c.role), th(c.department), th(c.state), th(c.task), th(c.runs), th(c.tokens)])]), tableBody])]),
      el("section", "bfw-panel", [heading(labels.sourcesHeading), sourcesList, tallies]),
    ]),
    inspector,
  ], { role: "region", "aria-label": labels.region });
  parent.append(root);

  let selected: string | undefined;
  let destroyed = false;
  let pending = false;

  const departmentLabel = (state: WorldState, id: string | undefined) => (id ? state.departments.find((department) => department.id === id)?.label ?? id : labels.headquarters);
  const stateLabel = (agent: WorldAgent) => labels.states[agent.state];
  const autonomyLabel = (mode: string) => labels.autonomy[mode as keyof WorldLabels["autonomy"]] ?? mode;

  function replace(node: Element, children: Children): void {
    node.replaceChildren(...children.filter((child): child is Node | string => child !== false && child !== undefined));
  }

  // ── Focus survives a redraw: the focused control is found again by its key ────
  const focusKey = () => (doc.activeElement instanceof Element && root.contains(doc.activeElement) ? doc.activeElement.getAttribute("data-focus") : null);
  function restoreFocus(key: string | null): void {
    if (!key) return;
    const target = [...root.querySelectorAll("[data-focus]")].find((node) => node.getAttribute("data-focus") === key);
    if (target && "focus" in target) (target as HTMLElement).focus();
  }

  // ── The office ─────────────────────────────────────────────────────────────────
  function drawOffice(state: WorldState): SVGElement {
    const layout = layoutOffice(state.agents, state.departments, labels.headquarters);
    const at = new Map(layout.desks.map((desk) => [desk.agentId, desk.at]));
    const waiting = new Set(state.approvals.map((approval) => approval.agentId));
    const rooms = layout.rooms.map((room) =>
      svg("g", { class: "bfw-room" }, [
        svg("polygon", { class: "bfw-wall bfw-wall-back", points: pointsAttr(room.backWall) }),
        svg("polygon", { class: "bfw-wall bfw-wall-side", points: pointsAttr(room.sideWall) }),
        svg("polygon", { class: "bfw-floor", points: pointsAttr(room.floor) }),
        svg("text", { class: "bfw-room-label", x: room.labelAt[0], y: room.labelAt[1], "text-anchor": "middle" }, [room.label]),
      ]),
    );
    const desks = layout.desks.map((desk) => {
      const agent = state.agents.find((entry) => entry.id === desk.agentId)!;
      const [x, y] = desk.at;
      const role = agent.executive ? labels.executive : agent.lead ? labels.lead : undefined;
      const name = `${agent.id}, ${stateLabel(agent)}${role ? `, ${role}` : ""}`;
      const node = svg("g", { class: `bfw-agent bfw-state-${agent.state}${selected === agent.id ? " bfw-selected" : ""}`, role: "button", tabindex: 0, "aria-label": name, "aria-pressed": String(selected === agent.id), "data-agent": agent.id, "data-focus": `agent:${agent.id}` }, [
        svg("title", {}, [name]),
        svg("polygon", { class: "bfw-desk-top", points: pointsAttr(desk.top) }),
        svg("polygon", { class: "bfw-desk-left", points: pointsAttr(desk.left) }),
        svg("polygon", { class: "bfw-desk-right", points: pointsAttr(desk.right) }),
        svg("ellipse", { class: "bfw-shadow", cx: x, cy: y, rx: 11, ry: 5 }),
        svg("path", { class: "bfw-body", d: `M${x - 9},${y} q0,-20 9,-20 q9,0 9,20 z` }),
        svg("circle", { class: "bfw-head", cx: x, cy: y - 27, r: 7 }),
        svg("circle", { class: "bfw-ring", cx: x, cy: y - 27, r: 10.5 }),
        waiting.has(agent.id) || ATTENTION_STATES.has(agent.state) ? svg("g", { class: "bfw-alert" }, [svg("circle", { cx: x + 10, cy: y - 38, r: 6 }), svg("text", { x: x + 10, y: y - 35, "text-anchor": "middle" }, ["!"])]) : undefined,
        svg("text", { class: "bfw-name", x, y: y + 14, "text-anchor": "middle" }, [agent.id]),
        agent.state !== "idle" ? svg("text", { class: "bfw-doing", x, y: y + 25, "text-anchor": "middle" }, [agent.tool && agent.state === "executing" ? agent.tool : stateLabel(agent)]) : undefined,
      ]);
      return node;
    });
    // The latest messages, newest drawn last (and animated); an agent no longer in the world draws no arc.
    const arcs = state.messages.slice(-3).flatMap((message, index, recent) => {
      const from = at.get(message.from);
      if (!from) return [];
      return message.to.flatMap((to) => {
        const target: Point | undefined = at.get(to);
        return target ? [svg("path", { class: `bfw-message${index === recent.length - 1 ? " bfw-message-new" : ""}`, d: arcPath(from, target) })] : [];
      });
    });
    const [minX, minY, width, height] = layout.box;
    return svg("svg", { class: "bfw-svg", viewBox: `${minX.toFixed(0)} ${minY.toFixed(0)} ${width.toFixed(0)} ${height.toFixed(0)}`, role: "group", "aria-label": labels.office }, [...rooms, ...desks, svg("g", { class: "bfw-messages", "aria-hidden": "true" }, arcs)]);
  }

  // ── The feed ───────────────────────────────────────────────────────────────────
  function feedLine(event: WorkforceEvent): string | undefined {
    const f = labels.feed;
    switch (event.type) {
      case "workforce.started": return formatLabel(f.started, { name: event.name });
      case "workforce.stopped": return formatLabel(f.stoppedLine, { reason: event.reason });
      case "task.assigned": return formatLabel(f.assigned, { agent: event.agentId, task: event.task });
      case "run.settled":
        return event.outcome === "finished" ? formatLabel(f.finished, { agent: event.agentId }) : event.outcome === "cancelled" ? formatLabel(f.cancelled, { agent: event.agentId }) : formatLabel(f.failed, { agent: event.agentId, error: event.error ?? event.outcome });
      case "message.sent": return formatLabel(f.message, { from: event.from, event: event.event, to: event.to.join(", ") || "—" });
      case "approval.requested": return formatLabel(f.approvalRequested, { agent: event.agentId, tool: event.tool });
      case "approval.resolved": return event.by === "timeout" ? f.timedOut : event.approved ? f.approved : f.declined;
      case "action.recorded": return formatLabel(event.duplicate ? f.actionDuplicate : f.action, { agent: event.agentId, summary: event.summary });
      case "source.read": return `${formatLabel(f.sourceRead, { source: event.sourceId, fresh: number.format(event.fresh) })}${event.fixture ? ` (${labels.fixture})` : ""}`;
      case "source.failed": return formatLabel(f.sourceFailed, { source: event.sourceId, reason: event.reason });
      case "knowledge.updated": return formatLabel(f.knowledge, { agent: event.agentId, title: event.title });
      case "budget.threshold.reached": return f.budgetReached;
      case "runtime.recovered": return formatLabel(f.recovered, { count: number.format(event.redispatched.length) });
      default: return undefined;
    }
  }

  // ── One render ─────────────────────────────────────────────────────────────────
  function render(): void {
    pending = false;
    if (destroyed) return;
    const state = options.store.get();
    const keep = focusKey();
    const counts = worldCounts(state);

    title.textContent = state.name ? `${labels.title} · ${state.name}` : labels.title;
    autonomy.textContent = state.running ? autonomyLabel(state.autonomy) : `${autonomyLabel(state.autonomy)} · ${labels.stopped}`;
    autonomy.className = `bfw-badge bfw-autonomy-${state.autonomy}`;
    status.textContent = formatLabel(labels.statusLine, { working: number.format(counts.working), idle: number.format(counts.idle), waiting: number.format(counts.waiting), failed: number.format(counts.failed) });
    spend.textContent = state.capMc !== undefined ? formatLabel(labels.spentOfCap, { spent: usd(state.spentMc), cap: usd(state.capMc) }) : formatLabel(labels.spent, { spent: usd(state.spentMc) });

    // Offered until anything ran: after that, work comes from people and events.
    startButton.hidden = !state.running || state.agents.some((entry) => entry.runs > 0);

    replace(notices, [
      state.fixture && el("p", "bfw-notice bfw-notice-fixture", [labels.fixtureNotice]),
      state.budgetReached && el("p", "bfw-notice bfw-notice-warn", [labels.budgetReached], { role: "alert" }),
    ]);

    replace(office, [drawOffice(state)]);

    replace(approvalsList, state.approvals.length === 0
      ? [el("li", "bfw-empty", [labels.approvalsEmpty])]
      : state.approvals.map((approval) =>
          el("li", "bfw-approval", [
            el("p", "bfw-approval-ask", [formatLabel(labels.approvalAsk, { agent: approval.agentId, tool: approval.tool })]),
            el("p", "bfw-approval-summary", [approval.summary]),
            options.actions?.approve && el("div", "bfw-approval-actions", [
              el("button", "bfw-button bfw-approve", [labels.approve], { type: "button", "data-approval": approval.id, "data-answer": "yes", "data-focus": `approve:${approval.id}` }),
              el("button", "bfw-button bfw-decline", [labels.decline], { type: "button", "data-approval": approval.id, "data-answer": "no", "data-focus": `decline:${approval.id}` }),
            ]),
          ]),
        ));

    const lines = state.feed.flatMap((event) => {
      const text = feedLine(event);
      return text ? [el("li", `bfw-feed-item bfw-feed-${event.type.replace(/\./g, "-")}`, [el("time", "bfw-time", [new Date(event.ts).toLocaleTimeString(locale)], { datetime: new Date(event.ts).toISOString() }), text])] : [];
    });
    replace(feedList, lines.length > 0 ? lines.reverse() : [el("li", "bfw-empty", [labels.activityEmpty])]);

    replace(tableBody, state.agents.map((agent) =>
      el("tr", `bfw-row bfw-state-${agent.state}${selected === agent.id ? " bfw-selected" : ""}`, [
        el("th", undefined, [el("button", "bfw-link", [agent.id], { type: "button", "data-agent": agent.id, "data-focus": `row:${agent.id}` })], { scope: "row" }),
        el("td", undefined, [agent.role]),
        el("td", undefined, [departmentLabel(state, agent.department)]),
        el("td", undefined, [el("span", `bfw-pill bfw-state-${agent.state}`, [stateLabel(agent)])]),
        el("td", "bfw-task", [agent.task ?? labels.inspectorNone]),
        el("td", "bfw-num", [number.format(agent.runs)]),
        el("td", "bfw-num", [number.format(agent.tokens)]),
      ]),
    ));

    replace(sourcesList, state.sources.length === 0
      ? [el("li", "bfw-empty", [labels.sourcesEmpty])]
      : state.sources.map((source) =>
          el("li", `bfw-source${source.failed ? " bfw-source-failed" : ""}`, [
            el("span", "bfw-source-id", [source.id]),
            source.fixture && el("span", "bfw-pill bfw-fixture", [labels.fixture]),
            el("span", "bfw-source-count", [formatLabel(labels.sourceItems, { items: number.format(source.items), reads: number.format(source.reads) })]),
            source.failed && el("span", "bfw-source-error", [source.failed]),
          ]),
        ));
    tallies.textContent = `${formatLabel(labels.knowledgeCount, { count: number.format(state.knowledge) })} · ${formatLabel(labels.actionsCount, { count: number.format(state.actions) })}`;

    const agent = selected ? state.agents.find((entry) => entry.id === selected) : undefined;
    if (!agent) inspector.setAttribute("hidden", "");
    else {
      inspector.removeAttribute("hidden");
      inspectorTitle.textContent = agent.id;
      const fact = (term: string, value: string) => [el("dt", undefined, [term]), el("dd", undefined, [value])];
      replace(inspectorBody, [
        ...fact(labels.inspectorRole, agent.role),
        ...fact(labels.inspectorDepartment, departmentLabel(state, agent.department)),
        ...fact(labels.columns.state, stateLabel(agent)),
        ...fact(labels.inspectorTask, agent.task ?? labels.inspectorNone),
        ...fact(labels.inspectorTool, agent.tool ?? labels.inspectorNone),
        ...fact(labels.inspectorOutput, agent.output ?? labels.inspectorNone),
        ...fact(labels.inspectorRuns, number.format(agent.runs)),
        ...fact(labels.inspectorTokens, number.format(agent.tokens)),
        ...fact(labels.inspectorActions, number.format(agent.actions)),
      ]);
      taskInput.placeholder = formatLabel(labels.assignPlaceholder, { agent: agent.id });
    }
    restoreFocus(keep);
  }

  const request = () => {
    if (pending || destroyed) return;
    pending = true;
    schedule(render);
  };

  function select(agentId: string | undefined): void {
    selected = agentId;
    render();
  }
  /** A click on the agent already open closes it. */
  const toggle = (agentId: string) => select(agentId === selected ? undefined : agentId);

  // ── Input: one listener per kind, on the root ──────────────────────────────────
  root.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const approval = target?.closest("[data-approval]");
    if (approval) {
      options.actions?.approve?.(approval.getAttribute("data-approval")!, approval.getAttribute("data-answer") === "yes");
      return;
    }
    const agent = target?.closest("[data-agent]");
    if (agent) toggle(agent.getAttribute("data-agent")!);
  });
  root.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (event.key === "Escape" && selected) return select(undefined);
    if ((event.key === "Enter" || event.key === " ") && target?.matches("g[data-agent]")) {
      event.preventDefault();
      toggle(target.getAttribute("data-agent")!);
    }
  });
  closeButton.addEventListener("click", () => select(undefined));
  startButton.addEventListener("click", () => {
    startButton.hidden = true;
    options.actions?.kickoff?.();
  });
  assignForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const task = taskInput.value.trim();
    if (!selected || !task) return;
    options.actions?.assign?.(selected, task);
    taskInput.value = "";
  });

  const off = options.store.subscribe(request);
  render();

  return {
    element: root,
    render,
    select,
    destroy() {
      destroyed = true;
      off();
      root.remove();
    },
  };
}
