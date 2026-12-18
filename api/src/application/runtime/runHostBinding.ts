/**
 * runHostBinding — the ONE answer to "will this run execute on an on-prem agent host?".
 *
 * The dispatcher (`startDispatchedExecution`) delivers a run to a host exactly when a host is
 * PINNED (the per-run `agentHostId`, else the ticket's `assigned_agent_host_id`) AND the agent
 * that executes it permits host execution (`runtime_support !== 'cloud'`). That decision is
 * {@link isHostBoundRun}, and the dispatcher itself calls it — so a caller that asks the same
 * question before dispatching ({@link wouldRunOnHost}) cannot drift from where the run goes.
 *
 * PRD 48 §4.6 asks it before a merge grant is accepted: a grant is for a CLOUD run only.
 */
import type { Env } from '../../env';
import { agentAllowsHostExecution, resolveCloudAgent } from './cloudAgentEngine';
import { parseCloudAgentRef } from './cloudDispatch';

/**
 * What each place a run can execute can ENFORCE, as data (HOST-G015). A write-scoped run
 * (a write-path allowlist: the server-conversion agent) may run only where the allowlist is
 * enforced — the cloud run host wraps `repoWrite` and drops the shell
 * (`cloudAgent/runWritePaths.ts`); an on-prem host runs the engine natively with its own
 * tools and enforces nothing. The cloud sandboxes (Container, GitHub Actions) need no entry:
 * the cloud run host gives a scoped run no sandbox at all.
 */
const RUN_HOST_ENFORCES = {
  cloud: { writeScope: true },
  'agent-host': { writeScope: false },
} as const satisfies Record<string, { writeScope: boolean }>;

/** THE predicate: may an on-prem agent host run this run at all? A write-scoped run needs a host that enforces it. */
export const agentHostMayRun = (writeScoped: boolean): boolean => !writeScoped || RUN_HOST_ENFORCES['agent-host'].writeScope;

/** Why a pinned host was passed over, or null when the run is host-bound (or no host is pinned). */
export type HostBypassReason = 'cloud-only-agent' | 'write-scoped';

/**
 * Why a run with a pinned host still runs in the cloud: a cloud-only agent, or a
 * write-scoped run the host cannot enforce. Null when no host is pinned or the host takes it.
 */
export function hostBypassReason(
  pinnedHostId: number | null | undefined, runtimeSupport: string | undefined, writeScoped = false,
): HostBypassReason | null {
  if (pinnedHostId == null) return null;
  if (!agentAllowsHostExecution(runtimeSupport)) return 'cloud-only-agent';
  if (!agentHostMayRun(writeScoped)) return 'write-scoped';
  return null;
}

/**
 * The dispatcher's own routing rule: a pinned host AND an agent that may run on one AND,
 * for a write-scoped run, a host that enforces the scope.
 */
export function isHostBoundRun(pinnedHostId: number | null | undefined, runtimeSupport: string | undefined, writeScoped = false): boolean {
  return pinnedHostId != null && hostBypassReason(pinnedHostId, runtimeSupport, writeScoped) === null;
}

/**
 * Before dispatch: would this run be host-bound? Pins the host the dispatcher would pin and
 * resolves the agent it would resolve (the payload's `cloudAgentRef`, else the ticket's assigned
 * agent). With no named agent the dispatcher would pick a default whose runtime is not known yet,
 * so a pinned host answers "yes" — the conservative side for a grant that must not reach a host.
 */
export async function wouldRunOnHost(
  env: Env, tenantId: number,
  a: {
    agentHostId?: number | null; task: { assignedAgentHostId: number | null; assignedAgentRef: string | null }; payload?: string;
    /** The run is write-scoped (`runWritePaths.taskRunWritePaths`): the dispatcher never sends it to a host. */
    writeScoped?: boolean;
  },
): Promise<boolean> {
  const pinnedHostId = a.agentHostId ?? a.task.assignedAgentHostId;
  if (pinnedHostId == null) return false;
  // Whatever the agent: a write-scoped run is passed over by every host (`hostBypassReason`).
  if (!agentHostMayRun(a.writeScoped === true)) return false;
  const ref = parseCloudAgentRef(a.payload) ?? a.task.assignedAgentRef ?? undefined;
  if (!ref) return true;
  const agent = await resolveCloudAgent(env, tenantId, ref);
  return isHostBoundRun(pinnedHostId, agent.runtimeSupport);
}
