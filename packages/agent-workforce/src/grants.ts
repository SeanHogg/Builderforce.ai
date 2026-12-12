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
  /** The ids of the ENABLED sources that read a live network host (the host's fetch path, not fixtures): the review marks them. Absent: none. */
  networkSources?: string[];
  /** The most the workforce can spend: its own daily/monthly caps, and what the agents' own limits add up to. */
  ceiling: { usdPerDay?: number; usdPerMonth?: number; agentsUsd?: number; agentsTokens?: number };
}

const isOrg = (value: WorkforceManifest | WorkforceOrg): value is WorkforceOrg => Array.isArray((value as WorkforceOrg).agents);

const FIXTURE_CONNECTORS: ReadonlySet<string> = new Set(BUILTIN_CONNECTORS.filter((connector) => connector.fixture === true).map((connector) => connector.id));
const NETWORK_CONNECTORS: ReadonlySet<string> = new Set(BUILTIN_CONNECTORS.filter((connector) => connector.network === true).map((connector) => connector.id));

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
    networkSources: org.sources.filter((entry) => entry.enabled && NETWORK_CONNECTORS.has(entry.connector)).map((entry) => entry.id),
    ceiling: {
      ...(org.budget.usdPerDay !== undefined ? { usdPerDay: org.budget.usdPerDay } : {}),
      ...(org.budget.usdPerMonth !== undefined ? { usdPerMonth: org.budget.usdPerMonth } : {}),
      ...(agentsUsd !== undefined ? { agentsUsd } : {}),
      ...(agentsTokens !== undefined ? { agentsTokens } : {}),
    },
  };
}

/** `failed`: accepted, but the host's activation threw — nothing runs, and the person is told so. */
export type GrantDecision = "pending" | "accepted" | "declined" | "failed";

/** What an agent's `assign`/`kickoff` answers while the workforce is not active. */
export const GRANTS_PENDING_MESSAGE = "waiting for a person to accept the grants";
export const GRANTS_DECLINED_MESSAGE = "The grants were declined: nothing runs in this workforce.";
export const GRANTS_FAILED_MESSAGE = "The workforce could not start after the grants were accepted: nothing runs.";

/**
 * THE grant-review prose a model is told (Agent World convergence D6) — read by every host's agent-team flow (the web
 * canvas's `workforceFlow.ts`, VS Code's `launchAppTool.ts` / `addAgentTeamTool.ts`), so what a person must do before
 * a workforce runs is worded once. Model-facing: English, not localized. The button labels are the Agent World's own.
 */
export const GRANTS_ACCEPT_BUTTON = "Accept and activate";
export const GRANTS_START_BUTTON = "Start the workforce";

export interface GrantsReviewWording {
  /** Where the review is on this host ("the Agent World", "the launcher page's Agent World"). */
  where: string;
  /** The host waits for a separate start after acceptance (the VS Code launcher); the web kicks off on acceptance. */
  thenStart?: boolean;
}

/** What a person must do before an agent team does anything, and that the model must tell them (it cannot press the buttons). */
export function grantsReviewNote({ where, thenStart = false }: GrantsReviewWording): string {
  const press = thenStart ? `"${GRANTS_ACCEPT_BUTTON}", then "${GRANTS_START_BUTTON}"` : `"${GRANTS_ACCEPT_BUTTON}"`;
  return `A person must review what the agent team asks for (its grants) and press ${press} in ${where}; nothing runs until then, and every external action then waits for a person's approval. You cannot press these buttons: tell the person to.`;
}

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
  /** Resolves `true` once active, `false` if declined or if activation failed. */
  activated(): Promise<boolean>;
}

/** `activate` runs once, on acceptance: the host's real start. Its failure is the host's to report; the gate moves to `failed`. */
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
          () => {
            state = "failed";
            notify();
            settle(false);
          },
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
