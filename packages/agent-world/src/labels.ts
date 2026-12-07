/**
 * Every word the Agent World shows. The view never hard-codes copy: a host passes its localized labels (the VS Code
 * extension from its l10n bundles, the web app from its message catalogs), and `DEFAULT_WORLD_LABELS` is the English
 * source each catalog translates. `{name}` placeholders are filled by `formatLabel`.
 */
import type { AgentRunState } from "./runState.js";

export interface WorldLabels {
  title: string;
  region: string;
  states: Record<AgentRunState, string>;
  autonomy: Record<"advisory" | "supervised" | "autonomous", string>;
  /** `{working} {idle} {waiting} {failed}` */
  statusLine: string;
  /** `{spent}` */
  spent: string;
  /** `{spent} {cap}` */
  spentOfCap: string;
  budgetReached: string;
  fixtureNotice: string;
  stopped: string;
  /** The button that hands the executive its opening task. */
  start: string;
  office: string;
  headquarters: string;
  lead: string;
  executive: string;
  approvalsHeading: string;
  approvalsEmpty: string;
  approve: string;
  decline: string;
  /** `{agent} {tool}` */
  approvalAsk: string;
  activityHeading: string;
  activityEmpty: string;
  agentsHeading: string;
  sourcesHeading: string;
  sourcesEmpty: string;
  /** `{items} {reads}` */
  sourceItems: string;
  fixture: string;
  /** `{count}` */
  knowledgeCount: string;
  /** `{count}` */
  actionsCount: string;
  columns: { agent: string; role: string; department: string; state: string; task: string; runs: string; tokens: string };
  inspectorClose: string;
  inspectorRole: string;
  inspectorDepartment: string;
  inspectorTask: string;
  inspectorTool: string;
  inspectorOutput: string;
  inspectorRuns: string;
  inspectorTokens: string;
  inspectorActions: string;
  inspectorNone: string;
  /** `{agent}` */
  assignPlaceholder: string;
  assign: string;
  /** Feed lines. */
  feed: {
    /** `{name}` */
    started: string;
    /** `{reason}` */
    stoppedLine: string;
    /** `{agent} {task}` */
    assigned: string;
    /** `{agent}` */
    finished: string;
    /** `{agent} {error}` */
    failed: string;
    /** `{agent}` */
    cancelled: string;
    /** `{from} {event} {to}` */
    message: string;
    /** `{agent} {tool}` */
    approvalRequested: string;
    approved: string;
    declined: string;
    timedOut: string;
    /** `{agent} {summary}` */
    action: string;
    /** `{agent} {summary}` */
    actionDuplicate: string;
    /** `{source} {fresh}` */
    sourceRead: string;
    /** `{source} {reason}` */
    sourceFailed: string;
    /** `{agent} {title}` */
    knowledge: string;
    budgetReached: string;
    /** `{count}` */
    recovered: string;
  };
}

export const DEFAULT_WORLD_LABELS: WorldLabels = {
  title: "Agent World",
  region: "Agent World: the workforce's agents, approvals and activity",
  states: { idle: "Idle", thinking: "Thinking", executing: "Working", waiting: "Waiting", failed: "Failed", recovering: "Recovering" },
  autonomy: { advisory: "Advisory", supervised: "Supervised", autonomous: "Autonomous" },
  statusLine: "{working} working · {idle} idle · {waiting} waiting · {failed} failed",
  spent: "Spent {spent}",
  spentOfCap: "Spent {spent} of {cap} today",
  budgetReached: "The daily budget is spent: no new work starts today.",
  fixtureNotice: "Fixture data: the sources in this launch are test fixtures, not live feeds.",
  stopped: "Stopped",
  start: "Start the workforce",
  office: "The office",
  headquarters: "Headquarters",
  lead: "Lead",
  executive: "Executive",
  approvalsHeading: "Waiting for you",
  approvalsEmpty: "Nothing is waiting for your approval.",
  approve: "Approve",
  decline: "Decline",
  approvalAsk: "{agent} asks to run {tool}",
  activityHeading: "Activity",
  activityEmpty: "No activity yet.",
  agentsHeading: "Agents",
  sourcesHeading: "Sources",
  sourcesEmpty: "No source read yet.",
  sourceItems: "{items} items · {reads} reads",
  fixture: "fixture",
  knowledgeCount: "{count} knowledge records",
  actionsCount: "{count} simulated actions",
  columns: { agent: "Agent", role: "Role", department: "Department", state: "State", task: "Task", runs: "Runs", tokens: "Tokens" },
  inspectorClose: "Close",
  inspectorRole: "Role",
  inspectorDepartment: "Department",
  inspectorTask: "Working on",
  inspectorTool: "Last tool",
  inspectorOutput: "Last answer",
  inspectorRuns: "Runs",
  inspectorTokens: "Tokens",
  inspectorActions: "Simulated actions",
  inspectorNone: "—",
  assignPlaceholder: "Give {agent} a task…",
  assign: "Assign",
  feed: {
    started: "{name} started",
    stoppedLine: "The workforce stopped: {reason}",
    assigned: "{agent} took on: {task}",
    finished: "{agent} finished",
    failed: "{agent} failed: {error}",
    cancelled: "{agent} was stopped",
    message: "{from} → {to}: {event}",
    approvalRequested: "{agent} asks to run {tool}",
    approved: "Approved",
    declined: "Declined",
    timedOut: "Approval timed out",
    action: "{agent} (simulated): {summary}",
    actionDuplicate: "{agent} repeated an action already recorded: {summary}",
    sourceRead: "{source}: {fresh} new items",
    sourceFailed: "{source} could not be read: {reason}",
    knowledge: "{agent} recorded: {title}",
    budgetReached: "The daily budget was reached",
    recovered: "Recovered from a checkpoint; {count} tasks resumed",
  },
};

/** A label with its `{name}` placeholders filled; an unknown placeholder stays as written. */
export function formatLabel(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** The defaults with a host's labels laid over them, one level deep in each group. */
export function resolveWorldLabels(overrides: DeepPartial<WorldLabels> = {}): WorldLabels {
  const base = DEFAULT_WORLD_LABELS;
  return {
    ...base,
    ...(overrides as Partial<WorldLabels>),
    states: { ...base.states, ...overrides.states },
    autonomy: { ...base.autonomy, ...overrides.autonomy },
    columns: { ...base.columns, ...overrides.columns },
    feed: { ...base.feed, ...overrides.feed },
  } as WorldLabels;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends Record<string, unknown> ? Partial<T[K]> : T[K] };
