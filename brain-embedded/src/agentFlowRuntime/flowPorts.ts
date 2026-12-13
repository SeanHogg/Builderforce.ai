/**
 * The PORTS a host binds to run Agent Flow, and the one read that turns them into a run's flow. The plan, the roles, the directive
 * and the spawn rules are shared code; a host (VS Code, the web) supplies only what exists on its machine:
 *
 *  - `roster`       the agents this host can hand work to (installed ACP agents; the app's workforce agents on the web);
 *  - `viewerTier`   the last-known account tier (the READ only; keeping it through a failed read is `createViewerTierReader`);
 *  - `byoIds`       the model ids the viewer's own connected accounts serve (a Free viewer's pin on one of them holds);
 *  - `flowSettings` the person's Agent Flow policy: read now, and watch for changes;
 *  - `handOff`      spawn a child as executor or reviewer (`spawnAgent.ts`).
 *
 * A port a host cannot bind degrades, it does not break: no roster is the Brain alone, a failed read is reported and answers its
 * neutral value (no agents, the Free tier, no own-account models).
 */
import type { AgentFlowPolicy } from '../agentFlow';
import type { LocalAgentOption } from '../localAgents';
import type { ViewerTier } from '../modelIdentity';
import { createAgentFlowRun, type AgentFlowRun } from './flowRun';

/** Something to stop listening with. */
export interface FlowDisposable {
  dispose(): void;
}

export interface FlowRosterPort {
  /** Every agent this host could hand work to, ready or not (`LocalAgentOption.available` is the readiness). */
  list(): Promise<readonly LocalAgentOption[]>;
}

export interface FlowViewerTierPort {
  read(): Promise<ViewerTier>;
}

export interface FlowByoIdsPort {
  read(): Promise<ReadonlySet<string>>;
}

export interface FlowSettingsPort {
  read(): AgentFlowPolicy;
  /** Told when the person changes the policy; the Agents tab and a running flow then read the same new value. */
  watch(onChange: () => void): FlowDisposable;
}

/** A child to start: the slice, the role it fills, and who/what it runs as. */
export interface FlowHandOffRequest {
  label: string;
  task: string;
  role: string;
  context?: string;
  /** Host-owned fields the persona resolution decided (who the child runs as, its model plan); the host's own handOff reads them. */
  as: Readonly<Record<string, unknown>>;
}

/** What starting a child answers: the tool result the model reads (a handle for a child that runs on, or the child's own report). */
export type FlowHandOffResult = ({ ok: true } & Record<string, unknown>) | { ok: false; error: string };

export interface FlowHandOffPort {
  spawn(request: FlowHandOffRequest): Promise<FlowHandOffResult> | FlowHandOffResult;
}

export interface AgentFlowPorts {
  roster: FlowRosterPort;
  viewerTier: FlowViewerTierPort;
  byoIds: FlowByoIdsPort;
  flowSettings: FlowSettingsPort;
  /** Where a failed read is reported (never swallowed). */
  report(what: string, error: unknown): void;
}

/** A host with no agents to hand work to: the Brain alone. */
export const NO_ROSTER: FlowRosterPort = { list: async () => [] };

/**
 * This run's Agent Flow, read now. Every read is independent: one that fails is reported and answers its neutral value,
 * so the flow still plans (the tier read never throws by contract of `createViewerTierReader`).
 */
export async function readAgentFlowRun(ports: AgentFlowPorts): Promise<AgentFlowRun> {
  const guarded = async <T>(what: string, read: () => Promise<T>, neutral: T): Promise<T> => {
    try {
      return await read();
    } catch (error) {
      ports.report(what, error);
      return neutral;
    }
  };
  const [agents, tier, byoIds] = await Promise.all([
    guarded('the Agent Flow roster could not be read; the Brain works alone', () => ports.roster.list(), [] as readonly LocalAgentOption[]),
    guarded('the account tier could not be read; treating the account as free', () => ports.viewerTier.read(), 'free' as ViewerTier),
    guarded('the connected-account models could not be read; a pin on one of them runs on auto', () => ports.byoIds.read(), new Set<string>() as ReadonlySet<string>),
  ]);
  return createAgentFlowRun(agents, ports.flowSettings.read(), tier, byoIds);
}
