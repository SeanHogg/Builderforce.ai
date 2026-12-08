/**
 * cloudSurfaceRouting — where a cloud run executes. There is ONE cloud runtime: every run, on every
 * plan, runs the one engine (`cloudAgentEngine.ts`) on the durable runner (CloudRunnerDO), and gets
 * a SANDBOX — a real shell and a working tree — from:
 *   • the Cloudflare Container (`sandbox/runSandbox.ts`), whenever one is bound and the
 *     ticket's repository can be cloned — the default; or
 *   • the repo's own GitHub Actions runner (`github_actions`), opted into per agent.
 * A run with neither still runs, editing over the git API without a shell, and its
 * timeline says why.
 *
 * The plan decides what a run is CHARGED (the monthly cloud-run allowance) — never where
 * it runs or what it can do. The `container` surface value (and the `containerRuntime`
 * plan feature that gated it) is legacy from when a container ran its own loop.
 *
 * Single source of truth for the routing decision so dispatch (runtime) and the
 * test agree on which surface a run targets.
 */

/**
 * Where a cloud run's SANDBOX comes from. There is ONE cloud runtime: every run, on every
 * plan, runs the one engine on the durable runner (CloudRunnerDO). The surface says only
 * what serves its shell and working tree — the Cloudflare Container (`durable`, the
 * default) or the repo's own GitHub Actions runner (`github_actions`). The plan decides
 * what a run is charged (the monthly cloud-run allowance), never where it runs.
 */
export type CloudSurface = 'durable' | 'github_actions';

/**
 * Every surface value the platform accepts. `ide_agents.runtime_surface` is
 * varchar(16), so a value MUST stay within 16 characters — 'github_actions' is 14.
 * `container` is LEGACY: rows written while a container ran its own loop still hold it,
 * and it resolves to the one cloud runtime. Exported so the API's validation whitelist
 * and this union can never drift.
 */
export const CLOUD_SURFACES = ['durable', 'container', 'github_actions'] as const;

/**
 * Resolve the surface a run targets: the repo's Actions runners when the agent chose
 * them, else the one cloud runtime. An explicitly-pinned host is the customer's own
 * machine and is dispatched before this matters, so it reads as the cloud runtime here.
 * Unknown values (a row written by a client ahead of the server) degrade to the default
 * rather than failing a dispatch.
 */
export function resolveCloudSurface(agentSurface: string | undefined | null, hasExplicitHost: boolean): CloudSurface {
  return !hasExplicitHost && agentSurface === 'github_actions' ? 'github_actions' : 'durable';
}

/**
 * The executors a cloud run can land on — both are the durable runner driving the one
 * engine; `github_actions` additionally queues the repo's runner as its sandbox. Actions
 * is dispatched and then polled, which is why it carries its own (longer) silence
 * ceiling. There is no in-request Worker executor — a `waitUntil` background loop cannot
 * outlast the ~30s serverless wall, so {@link chooseCloudExecutor} fails fast to
 * `unavailable` rather than starting a run that provably cannot finish.
 */
export type CloudExecutor = 'durable' | 'github_actions';
type CloudDispatchTarget = CloudExecutor | 'unavailable';

/**
 * Decide which cloud executor a run lands on. Pure + exhaustively testable:
 *   1. `github_actions` — the agent chose it, the repo carries the agent workflow, and a
 *      durable runner exists to drive the engine its runner serves;
 *   2. `durable` — whenever the durable runner is bound;
 *   3. `unavailable` — no durable runner. Dispatch fails fast.
 */
export function chooseCloudExecutor(caps: {
  hasCloudRunner: boolean;
  /** The agent asked to run on the repo's GitHub Actions runners. */
  wantsGithubActions?: boolean;
  /**
   * The agent workflow is present in the linked repo AND the credential can dispatch
   * it — a "can we queue work" signal: an Actions runner does not exist until GitHub
   * schedules one, so there is no liveness to probe.
   */
  githubActionsAvailable?: boolean;
}): CloudDispatchTarget {
  if (!caps.hasCloudRunner) return 'unavailable';
  return caps.wantsGithubActions && caps.githubActionsAvailable ? 'github_actions' : 'durable';
}

/**
 * Probe a Cloudflare Container's `/health` (bounded, never throws): the web-scan stages
 * and managed hosts check an instance is live before handing it work. Returns false on
 * any error/timeout/non-200.
 */
export async function probeContainerHealth(stub: { fetch: (input: string, init?: RequestInit) => Promise<Response> }): Promise<boolean> {
  try {
    const res = await stub.fetch('https://agent-container/health', { signal: AbortSignal.timeout(8000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Human-readable name for a cloud agent run by surface — the canonical taxonomy.
 *  Used in dispatch telemetry so the timeline says exactly which cloud surface ran.
 *  There is ONE engine, so only the surface varies — the label is just "Cloud Agent"
 *  plus the surface (no engine-version prefix). */
export function cloudAgentTypeLabel(surface: string): string {
  if (surface === 'github_actions') return 'Cloud Agent (GitHub Actions)';
  return 'Cloud Agent (Durable Object)';
}
