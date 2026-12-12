/**
 * Every word the Agent World shows. The view never hard-codes copy: a host passes its localized labels (the VS Code
 * extension from its l10n bundles, the web app from its message catalogs), and `DEFAULT_WORLD_LABELS` is the English
 * source each catalog translates. `{name}` placeholders are filled by `formatLabel`.
 */
import type { AgentRunState } from "./runState.js";

/**
 * A label that depends on a count: the form for the count's plural category (`Intl.PluralRules(locale)`), with `{count}`
 * filled. `one` and `other` are required (every locale has them); `zero`, `two`, `few`, `many` only where a language
 * needs them, and a missing category falls back to `other`.
 */
export interface PluralLabel {
  zero?: string;
  one: string;
  two?: string;
  few?: string;
  many?: string;
  other: string;
}

/** A plain label, or one with plural forms. */
export type Label = string | PluralLabel;

/** What a grant-review panel says (AVR-16). */
export interface GrantLabels {
  heading: string;
  intro: string;
  /** Shown while the review waits for a person. */
  pending: string;
  declined: string;
  accepted: string;
  /** Accepted, but the host's activation failed: nothing is running. */
  failed: string;
  accept: string;
  decline: string;
  /** `{count}` agents asking */
  agentsHeading: Label;
  tools: string;
  noTools: string;
  budget: string;
  noBudget: string;
  /** `{count}` */
  budgetTokens: Label;
  /** `{count}` */
  budgetSteps: Label;
  /** The heading INCLUDING its colon ("Autonomy:"): each language punctuates its own. */
  autonomyHeading: string;
  externalHeading: string;
  externalSimulated: string;
  externalNone: string;
  effectBlocked: string;
  effectApproval: string;
  effectAllowed: string;
  /** `{tools}` */
  alwaysApprove: string;
  sourcesHeading: string;
  sourcesNone: string;
  /** A source the manifest turned off. */
  sourceOff: string;
  /** Marks an enabled source that reads a live network host. */
  sourceLive: string;
  ceilingHeading: string;
  /** `{amount}` */
  ceilingDay: string;
  /** `{amount}` */
  ceilingMonth: string;
  /** `{amount}` */
  ceilingAgents: string;
  /** `{count}`: the sum of the agents' own token limits. */
  ceilingTokens: Label;
  ceilingNone: string;
}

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
  /** The stop came from an estimate: a model had no known price, so the turn was counted at the role's ceiling. */
  budgetReachedEstimated: string;
  /** The MONTHLY cap stopped the workforce (the stop banner names which cap was hit). */
  budgetReachedMonth: string;
  budgetReachedMonthEstimated: string;
  /** Beside the running total when it counts a turn that had no known price: the figure is an estimate. The view prefixes it with "≈". */
  spentEstimated: string;
  /** `{spent} {estimated}`: the running total's line when it is an estimate; `{spent}` is the whole formatted line, `{estimated}` the `spentEstimated` word. */
  spentEstimatedLine: string;
  fixtureNotice: string;
  stopped: string;
  /** The button that hands the executive its opening task. */
  briefIntro: string;
  briefTitle: string;
  purpose: string;
  example: string;
  responsibilities: string;
  managerDuty: string;
  researchDuty: string;
  contentDuty: string;
  salesDuty: string;
  knowledgeDuty: string;
  reviewBrief: string;
  sendBrief: string;
  briefSent: string;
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
  /** `{count}` */
  sourceItems: Label;
  /** `{count}` */
  sourceReads: Label;
  fixture: string;
  /** `{count}` */
  knowledgeCount: Label;
  /** `{count}` */
  actionsCount: Label;
  /** `{count}`: spoken when the number of approvals waiting changes. */
  approvalsWaiting: Label;
  /** `{agent} {state}`: spoken when an agent's state changes. */
  announceState: string;
  /** How to use the office and the list without a mouse. */
  keyboardHint: string;
  grants: GrantLabels;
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
    budgetReachedMonth: string;
    /** `{count}` */
    recovered: Label;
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
  budgetReachedEstimated: "The daily budget is spent (estimated: a model had no known price): no new work starts today.",
  budgetReachedMonth: "The monthly budget is spent: no new work starts this month.",
  budgetReachedMonthEstimated: "The monthly budget is spent (estimated: a model had no known price): no new work starts this month.",
  spentEstimated: "estimated",
  spentEstimatedLine: "≈ {spent} ({estimated})",
  fixtureNotice: "Fixture data: the sources in this launch are test fixtures, not live feeds.",
  stopped: "Stopped",
  briefIntro: "Your manager uses this brief to assign work. You can follow each handoff in the shared office.",
  briefTitle: "Brief your growth manager",
  purpose: "What should the team accomplish?",
  example: "For example, find a market opportunity in the sample sources and draft a post for our sales team.",
  responsibilities: "Set team responsibilities",
  managerDuty: "Decide which opportunities to pursue and delegate the work.",
  researchDuty: "Check the sources and document evidence for promising leads.",
  contentDuty: "Turn a supported opportunity into a draft post.",
  salesDuty: "Qualify potential customers and prepare follow-up.",
  knowledgeDuty: "Link findings and decisions to their sources.",
  reviewBrief: "Review permissions and budget",
  sendBrief: "Send brief to manager",
  briefSent: "Brief sent. Follow the handoffs in team activity.",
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
  sourceItems: { one: "{count} item", other: "{count} items" },
  sourceReads: { one: "{count} read", other: "{count} reads" },
  fixture: "fixture",
  knowledgeCount: { one: "{count} knowledge record", other: "{count} knowledge records" },
  actionsCount: { one: "{count} simulated action", other: "{count} simulated actions" },
  approvalsWaiting: { one: "{count} approval waiting for you", other: "{count} approvals waiting for you" },
  announceState: "{agent}: {state}",
  keyboardHint: "Keyboard: Tab moves between agents and buttons, the arrow keys move between agents in the office, Enter or Space opens an agent, Escape closes it.",
  grants: {
    heading: "Review what this workforce asks for",
    intro: "Nothing runs until you accept. Every external action is simulated: it is recorded and nothing is sent outside.",
    pending: "Waiting for you to accept: no agent works until then.",
    declined: "Declined: nothing was started.",
    accepted: "Accepted: the workforce is active.",
    failed: "Accepted, but the workforce could not start: nothing is running.",
    accept: "Accept and activate",
    decline: "Decline",
    agentsHeading: { one: "{count} agent", other: "{count} agents" },
    tools: "Tools",
    noTools: "none",
    budget: "Budget",
    noBudget: "no limit",
    budgetTokens: { one: "{count} token", other: "{count} tokens" },
    budgetSteps: { one: "{count} step", other: "{count} steps" },
    autonomyHeading: "Autonomy:",
    externalHeading: "External actions (simulated)",
    externalSimulated: "simulated",
    externalNone: "No external actions.",
    effectBlocked: "blocked",
    effectApproval: "needs your approval",
    effectAllowed: "allowed",
    alwaysApprove: "Always asks you first: {tools}",
    sourcesHeading: "Sources",
    sourcesNone: "No sources.",
    sourceOff: "off",
    sourceLive: "live network read",
    ceilingHeading: "Total budget ceiling",
    ceilingDay: "{amount} per day",
    ceilingMonth: "{amount} per month",
    ceilingAgents: "The agents' own limits add up to {amount}",
    ceilingTokens: { one: "The agents' own limits add up to {count} token", other: "The agents' own limits add up to {count} tokens" },
    ceilingNone: "No ceiling is set.",
  },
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
    budgetReachedMonth: "The monthly budget was reached",
    recovered: { one: "Recovered from a checkpoint; {count} task resumed", other: "Recovered from a checkpoint; {count} tasks resumed" },
  },
};

const pluralRules = new Map<string, Intl.PluralRules>();
const rulesFor = (locale: string | undefined): Intl.PluralRules => {
  const key = locale ?? "";
  let rules = pluralRules.get(key);
  if (!rules) {
    try {
      rules = new Intl.PluralRules(locale);
    } catch {
      rules = new Intl.PluralRules("en");
    }
    pluralRules.set(key, rules);
  }
  return rules;
};

/** The form of a label for the values: a plural label is chosen by `values.count` and `locale`. */
export function pickLabel(label: Label, values: Readonly<Record<string, string | number>>, locale?: string): string {
  if (typeof label === "string") return label;
  const count = Number(values.count);
  if (!Number.isFinite(count)) return label.other;
  return label[rulesFor(locale).select(count)] ?? label.other;
}

/**
 * A label with its `{name}` placeholders filled; an unknown placeholder stays as written. A plural label is chosen by
 * `values.count` through `Intl.PluralRules(locale)`. With a `locale`, number values are written the way the locale
 * writes numbers; without one they are written as JavaScript does (a host that formats its own passes strings).
 */
export function formatLabel(label: Label, values: Readonly<Record<string, string | number>>, locale?: string): string {
  const numbers = locale ? new Intl.NumberFormat(locale) : undefined;
  return pickLabel(label, values, locale).replace(/\{(\w+)\}/g, (whole, key: string) => {
    if (!(key in values)) return whole;
    const value = values[key]!;
    return typeof value === "number" && numbers ? numbers.format(value) : String(value);
  });
}

/** An autonomy mode in the person's words; a mode this version does not know is shown as written. */
export function autonomyLabel(labels: Pick<WorldLabels, "autonomy">, mode: string): string {
  return labels.autonomy[mode as keyof WorldLabels["autonomy"]] ?? mode;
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
    grants: { ...base.grants, ...overrides.grants },
  } as WorldLabels;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends Record<string, unknown> ? Partial<T[K]> : T[K] };
