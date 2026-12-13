/**
 * THIS TAB's binding of the one workforce launch registry (`createProjectWorkforces`, `@builderforce/agent-workforce/browser`,
 * the same package the VS Code launcher builds its workforce on). All behaviour lives there (launch, kickoff after the
 * grants, stop with the run, the manifest follower, the `runtime.workforce_*` tools in the runtime); what this module
 * supplies is the tab's HOST SERVICES: the canvas open here (granted `canvas.*` tools, once a person accepted the grants),
 * the page's own fetch of the manifest's declared live-source hosts, and where a failure is recorded.
 *
 * Launched by a person (the preview's Agents view, Play) or by an agent (`runtime.workforce_launch`); either way the Agent
 * World shows it, and only a person approves what it asks to do.
 */
import {
  createManifestWorkforceRuntime,
  createProjectWorkforces,
  pageFetchSource,
  type BrowserWorkforceRuntime,
  type BrowserWorkforceServices,
  type LaunchedWorkforce as SharedLaunchedWorkforce,
  type WorkforceLaunch as SharedWorkforceLaunch,
} from '@builderforce/agent-workforce/browser';
import { signedInWorkforceFetch } from './platformMemory';
import { recordedFailure } from '@/lib/reportError';
import type { RunSession, RunWorkforceRuntime, WorkforceHostServices } from '@/lib/runTarget/runTarget';
import { workforceCanvasPort } from '@/lib/canvas/agentCanvasTools';
import { activeBoardSessionId } from '@/lib/canvas/activeBoardSessionId';

export type LaunchedWorkforce = SharedLaunchedWorkforce<RunSession>;
export type WorkforceLaunch = SharedWorkforceLaunch<RunSession>;

/**
 * What THIS TAB adds to a run's services port: the canvas open here (named by its board session id, so an agent's canvas
 * tool falls back to the API when no tab holds the canvas) and, when the run gives no host fetch, the page's own fetch of
 * the manifest's declared live-source hosts (the page's CSP allows https).
 */
export function tabWorkforceExtension(port: WorkforceHostServices, runtime: () => BrowserWorkforceRuntime | undefined): Partial<BrowserWorkforceServices> {
  return {
    platformFetch: signedInWorkforceFetch(),
    canvas: workforceCanvasPort(() => {
      const grants = runtime()?.current()?.grants;
      return !grants || grants.active();
    }, activeBoardSessionId),
    fetchSource: port.fetchSource ?? pageFetchSource(port.manifest),
  } as Partial<BrowserWorkforceServices>;
}

/** A run's workforce runtime over its services port: the Builderforce engine plus what this tab adds to the port. */
export function createTabRunWorkforce(services: () => Promise<WorkforceHostServices>): RunWorkforceRuntime {
  return createManifestWorkforceRuntime({ services, extend: (port, runtime) => tabWorkforceExtension(port, () => runtime) });
}

const registry = createProjectWorkforces<RunSession>({
  createRuntime: async (run) => createTabRunWorkforce(() => run.workforceHost!()),
  onError: (what) => recordedFailure(what, undefined),
});

export const {
  workforceFor,
  launchedWorkforces,
  subscribeWorkforces,
  runDeclaresAgents,
  runStopped,
  workforceRuntimeFor,
  workforceRuntimeForLaunch,
  launch: launchWorkforce,
  stop: stopWorkforce,
} = registry;
