/**
 * Grant review: what a workforce asks for BEFORE it works, and the gate a person opens by accepting it.
 *
 * `requestedGrants` reads the manifest (or its already-read organisation) into plain data a view can list: each agent
 * with its role, tools and budget; the autonomy mode; the external actions (always simulated in this runtime) and how
 * the mode treats them; the sources, fixtures labelled; and the budget ceiling. It invents nothing: every line is a
 * field of the manifest.
 *
 * `createGrantGate` holds the person's answer. Activation (starting on objectives, accepting tasks, recovering a
 * checkpoint) happens only after `accept()`; `decline()` means nothing ever runs. Hosts share one gate through
 * `startBrowserWorkforce({ awaitGrantAcceptance: true })`, so the VS Code launcher and the web Studio cannot disagree.
 */
import { BUILTIN_CONNECTORS } from "./intel.js";
import { readWorkforce, type AutonomyMode, type WorkforceManifest, type WorkforceOrg } from "./org.js";
import { EXTERNAL_TOOL_KEYS } from "./tools.js";

export interface AgentGrant {
  id: string;
  role: string;
  lead: boolean;
  executive: boolean;
  tools: string[];
  /** The subset of `tools` that act outside the workforce. */
  externalTools: string[];
  budget: { tokens?: number; usd?: number; steps?: number };
}

export interface ExternalActionGrant {
  tool: string;
  /** The agents that may call it. */
  agents: string[];
  /** Every external action is simulated: it is recorded in the audit trail and nothing leaves. */
  simulated: true;
  /** What the autonomy mode does with a call: `blocked` (advisory), `approval` (a person answers), `allowed`. */
  effect: "blocked" | "approval" | "allowed";
}

export interface SourceGrant {
  id: string;
  connector: string;
  enabled: boolean;
  fixture: boolean;
}

export interface RequestedGrants {
  name: string;
  autonomy: AutonomyMode;
  agents: AgentGrant[];
  externalActions: ExternalActionGrant[];
  /** Tools that always wait for a person, whatever the mode. */
  alwaysApprove: string[];
  sources: SourceGrant[];
  /** The most the workforce can spend: its own daily/monthly caps, and what the agents' own limits add up to. */
  ceiling: { usdPerDay?: number; usdPerMonth?: number; agentsUsd?: number; agentsTokens?: number };
}

const isOrg = (value: WorkforceManifest | WorkforceOrg): value is WorkforceOrg => Array.isArray((value as WorkforceOrg).agents);

const FIXTURE_CONNECTORS: ReadonlySet<string> = new Set(BUILTIN_CONNECTORS.filter((connector) => connector.fixture === true).map((connector) => connector.id));

/** What the workforce asks for, from a manifest or its organisation. Pure. */
export function requestedGrants(source: WorkforceManifest | WorkforceOrg): RequestedGrants {
  const org = isOrg(source) ? source : readWorkforce(source);
  const agents: AgentGrant[] = org.agents.map((agent) => ({
    id: agent.id,
    role: agent.role,
    lead: agent.lead,
    executive: agent.executive,
    tools: [...agent.tools],
    externalTools: agent.tools.filter((tool) => EXTERNAL_TOOL_KEYS.includes(tool)),
    budget: { ...(agent.budget ?? {}) },
  }));

  const always = new Set(org.approvals);
  const byTool = new Map<string, string[]>();
  for (const agent of agents) for (const tool of agent.externalTools) byTool.set(tool, [...(byTool.get(tool) ?? []), agent.id]);
  const effectOf = (tool: string): ExternalActionGrant["effect"] =>
    org.autonomy === "advisory" ? "blocked" : org.autonomy === "supervised" || always.has(tool) ? "approval" : "allowed";
  const externalActions = [...byTool].map(([tool, ids]): ExternalActionGrant => ({ tool, agents: ids, simulated: true, effect: effectOf(tool) }));

  const sum = (pick: (agent: AgentGrant) => number | undefined): number | undefined => {
    const values = agents.map(pick).filter((value): value is number => value !== undefined);
    return values.length > 0 ? values.reduce((total, value) => total + value, 0) : undefined;
  };
  const agentsUsd = sum((agent) => agent.budget.usd);
  const agentsTokens = sum((agent) => agent.budget.tokens);

  return {
    name: org.name,
    autonomy: org.autonomy,
    agents,
    externalActions,
    alwaysApprove: [...org.approvals],
    sources: org.sources.map((entry) => ({ id: entry.id, connector: entry.connector, enabled: entry.enabled, fixture: FIXTURE_CONNECTORS.has(entry.connector) })),
    ceiling: {
      ...(org.budget.usdPerDay !== undefined ? { usdPerDay: org.budget.usdPerDay } : {}),
      ...(org.budget.usdPerMonth !== undefined ? { usdPerMonth: org.budget.usdPerMonth } : {}),
      ...(agentsUsd !== undefined ? { agentsUsd } : {}),
      ...(agentsTokens !== undefined ? { agentsTokens } : {}),
    },
  };
}

export type GrantDecision = "pending" | "accepted" | "declined";

/** What an agent's `assign`/`kickoff` answers while the workforce is not active. */
export const GRANTS_PENDING_MESSAGE = "waiting for a person to accept the grants";
export const GRANTS_DECLINED_MESSAGE = "The grants were declined: nothing runs in this workforce.";

export interface GrantGate {
  readonly grants: RequestedGrants;
  state(): GrantDecision;
  /** True once accepted AND the host finished activating (provisioned, checkpoint recovered). */
  active(): boolean;
  /** A person accepts. First answer wins; a later call changes nothing. */
  accept(): void;
  /** A person declines. First answer wins; a later call changes nothing. */
  decline(): void;
  subscribe(listener: (state: GrantDecision) => void): () => void;
  /** Resolves `true` once active, `false` if declined. */
  activated(): Promise<boolean>;
}

/** `activate` runs once, on acceptance: the host's real start. Its failure is the host's to report. */
export function createGrantGate(grants: RequestedGrants, activate: () => Promise<void> | void = () => undefined): GrantGate {
  let state: GrantDecision = "pending";
  let active = false;
  const listeners = new Set<(state: GrantDecision) => void>();
  let settle!: (value: boolean) => void;
  const done = new Promise<boolean>((resolve) => (settle = resolve));
  const notify = () => {
    for (const listener of [...listeners]) listener(state);
  };
  return {
    grants,
    state: () => state,
    active: () => active,
    accept() {
      if (state !== "pending") return;
      state = "accepted";
      notify();
      void Promise.resolve()
        .then(activate)
        .then(
          () => {
            active = true;
            settle(true);
          },
          () => settle(false),
        );
    },
    decline() {
      if (state !== "pending") return;
      state = "declined";
      notify();
      settle(false);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    activated: () => done,
  };
}

const gates = new WeakMap<object, GrantGate>();

/** Remember which gate belongs to a workforce, so a host that only holds the workforce (the Studio) can find it. */
export function registerGrantGate(workforce: object, gate: GrantGate): void {
  gates.set(workforce, gate);
}

/** The gate of a workforce started with `awaitGrantAcceptance`; absent for one that started at once. */
export function grantGateOf(workforce: object): GrantGate | undefined {
  return gates.get(workforce);
}
