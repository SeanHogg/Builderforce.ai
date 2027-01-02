/**
 * The BROWSER side of the workforce tools (`runtime.workforce_*`, the shared `RUNTIME_TOOLS` contract): `/launch` for an
 * agent. Answered in the tab that holds the browser run (`browserRuntimeTools` routes here). The workforce semantics are the
 * run's runtime (`createWorkforceRuntime().call`) and the refusal → contract-code mapping is the contract's
 * (`workforceToolAnswer`, shared with the cloud container); this finds the run's runtime in the tab's registry and words the
 * one refusal only the browser can tell apart (agents declared now, but the run started before).
 *
 * There is deliberately no approve tool: under the manifest's autonomy a pending action waits for a PERSON in the
 * Agent World, and `status` only reports what waits.
 */
import { WORKFORCE_NOT_DECLARED, WORKFORCE_NOT_LAUNCHED, WORKFORCE_NOT_LAUNCHED_REASON, workforceToolAnswer, type RuntimeToolId } from '@builderforce/creation-canvas-contract';
import { advertisedToolName } from '@builderforce/agent-tools';
import { CANVAS_GRANTS_REVIEW_NOTE, manifestFilesDeclareAgents } from '@builderforce/agent-workforce';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import type { ActiveRun } from '@/lib/runTarget/activeRun';
import { restartableRunFor } from '@/lib/runTarget/runRestarts';
import { reportBackgroundFailure } from '@/lib/reportError';
import { workforceRuntimeFor, workforceRuntimeForLaunch } from '@/lib/workforce/tabWorkforces';

type Json = Record<string, unknown>;

const base = { target: 'browser' as const };

const NOT_DECLARED_REASON = `The running app's manifest declares no agents. Declare them (${advertisedToolName('app_manifest.add_agent')}) and run the app again.`;
/** The manifest declares agents NOW, but the run was started before it did (so it has no workforce host). */
const RUN_PREDATES_AGENTS_REASON = "The run started before the agents were declared. Restart the app's run (canvas_add_agent_team restarts it; in the IDE use workspace_application_stop then workspace_application_start), then call runtime.workforce_launch again.";

/** Whether the project's manifest, as it is now, declares agents (read through the run's owner in this tab). */
async function manifestNowDeclaresAgents({ projectId, siteId }: ActiveRun): Promise<boolean> {
  const owner = restartableRunFor(projectId, siteId);
  if (!owner) return false;
  try {
    return manifestFilesDeclareAgents(await owner.manifestFiles(), MANIFEST_READ_PATHS);
  } catch (error) {
    await reportBackgroundFailure({ message: `Reading the manifest to explain a workforce refusal: ${error instanceof Error ? error.message : String(error)}`, level: 'warning' });
    return false;
  }
}

export type WorkforceToolId = Extract<RuntimeToolId, `runtime.workforce_${string}`>;

/** The run's workforce runtime answers (`runtime.call`); the contract maps its result onto the stable codes. */
export async function runWorkforceTool(run: ActiveRun, tool: WorkforceToolId, args: Json): Promise<Json> {
  const launch = tool === 'runtime.workforce_launch';
  const notDeclared = async (): Promise<Json> => ({
    ok: false, ...base, code: WORKFORCE_NOT_DECLARED,
    reason: (await manifestNowDeclaresAgents(run)) ? RUN_PREDATES_AGENTS_REASON : NOT_DECLARED_REASON,
  });
  // A launch replaces a workforce still bound to an earlier run of the project; the other tools only read this run's.
  const runtime = launch ? await workforceRuntimeForLaunch(run.projectId, run.session) : await workforceRuntimeFor(run.projectId, run.session);
  if (!runtime) return launch ? notDeclared() : { ok: false, ...base, code: WORKFORCE_NOT_LAUNCHED, reason: WORKFORCE_NOT_LAUNCHED_REASON };
  const answered = await runtime.call(tool, args);
  if (!answered.ok && answered.refusal.code === 'not-declared') return notDeclared();
  return workforceToolAnswer(answered, { ...base, agentId: args.agentId, grantsNote: CANVAS_GRANTS_REVIEW_NOTE });
}
