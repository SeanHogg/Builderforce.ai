/**
 * The BROWSER executor of the workforce tools (`runtime.workforce_*`, the shared `RUNTIME_TOOLS` contract): `/launch`
 * for an agent. Answered in the tab that holds the browser run (`browserRuntimeTools` routes here), over this tab's
 * workforces (`browserWorkforces`). Every refusal carries a stable `code` from the contract.
 *
 * There is deliberately no approve tool: under the manifest's autonomy a pending action waits for a PERSON in the
 * Agent World, and `status` only reports what waits.
 */
import {
  WORKFORCE_NO_MODEL,
  WORKFORCE_NOT_DECLARED,
  WORKFORCE_NOT_LAUNCHED,
  type RuntimeToolId,
} from '@builderforce/creation-canvas-contract';
import { advertisedToolName } from '@builderforce/agent-tools';
import { declaresAgents, type WorkforceManifest } from '@builderforce/agent-workforce';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import type { ActiveRun } from '@/lib/runTarget/activeRun';
import { restartableRunFor } from '@/lib/runTarget/runRestarts';
import { workforceRuntimeFor, workforceRuntimeForLaunch } from './browserWorkforces';
import { GRANTS_REVIEW_NOTE } from './workforceFlow';

type Json = Record<string, unknown>;

const base = { target: 'browser' as const };

const NOT_DECLARED = {
  ok: false, ...base, code: WORKFORCE_NOT_DECLARED,
  reason: `The running app's manifest declares no agents. Declare them (${advertisedToolName('app_manifest.add_agent')}) and run the app again.`,
};
/** The manifest declares agents NOW, but the run was started before it did (so it has no workforce host). */
const RUN_PREDATES_AGENTS = {
  ok: false, ...base, code: WORKFORCE_NOT_DECLARED,
  reason: "The run started before the agents were declared. Restart the app's run (canvas_add_agent_team restarts it; in the IDE use workspace_application_stop then workspace_application_start), then call runtime.workforce_launch again.",
};
const NO_MODEL = {
  ok: false, ...base, code: WORKFORCE_NO_MODEL,
  reason: 'The manifest declares agents but no `ai` resource for them to think with. Add one (`resources: { ai: { type: "ai" } }`).',
};
const NOT_LAUNCHED = {
  ok: false, ...base, code: WORKFORCE_NOT_LAUNCHED,
  reason: 'No workforce is launched for this app. Call runtime.workforce_launch first.',
};

/** Whether the project's manifest files (path → content, `MANIFEST_READ_PATHS`) declare agents. Unreadable ⇒ false. */
export function manifestFilesDeclareAgents(files: Readonly<Record<string, string>>): boolean {
  try {
    const source = MANIFEST_READ_PATHS.map((path) => files[path]).find((text) => text !== undefined);
    const manifest: unknown = source === undefined ? undefined : JSON.parse(source);
    return typeof manifest === 'object' && manifest !== null && declaresAgents(manifest as WorkforceManifest);
  } catch {
    return false;
  }
}

/** Whether the project's manifest, as it is now, declares agents (read through the run's owner in this tab). */
async function manifestNowDeclaresAgents(projectId: string): Promise<boolean> {
  const owner = restartableRunFor(projectId);
  if (!owner) return false;
  try {
    return manifestFilesDeclareAgents(await owner.manifestFiles());
  } catch {
    return false;
  }
}

/** While the grant review waits (AVR-16), what the model must tell the person. */
const grantsNote = (grants: unknown): Json => (grants === 'pending' ? { grantsNote: GRANTS_REVIEW_NOTE } : {});

export type WorkforceToolId = Extract<RuntimeToolId, `runtime.workforce_${string}`>;

/** The run's workforce runtime answers (`runtime.call`); this maps its result onto the contract's codes. */
export async function runWorkforceTool(run: ActiveRun, tool: WorkforceToolId, args: Json): Promise<Json> {
  const launch = tool === 'runtime.workforce_launch';
  const notDeclared = async () => (await manifestNowDeclaresAgents(run.projectId) ? RUN_PREDATES_AGENTS : NOT_DECLARED);
  // A launch replaces a workforce still bound to an earlier run of the project; the other tools only read this run's.
  const runtime = launch ? await workforceRuntimeForLaunch(run.projectId, run.session) : await workforceRuntimeFor(run.projectId, run.session);
  if (!runtime) return launch ? notDeclared() : NOT_LAUNCHED;
  const answered = await runtime.call(tool, args);
  if (answered.ok) return { ok: true, ...base, ...answered.result, ...grantsNote(answered.result.grants) };
  const { refusal } = answered;
  switch (refusal.code) {
    case 'not-declared':
      return notDeclared();
    case 'no-model':
      return NO_MODEL;
    case 'not-launched':
      return NOT_LAUNCHED;
    case 'invalid-argument':
      return { ok: false, ...base, code: 'invalid_argument', reason: refusal.detail };
    case 'refused': {
      const agentId = typeof args.agentId === 'string' ? args.agentId.trim() : undefined;
      return { ok: false, ...base, code: 'refused', ...(agentId ? { agentId } : {}), reason: refusal.detail, ...(refusal.grants ? { grants: refusal.grants, ...grantsNote(refusal.grants) } : {}) };
    }
    default:
      return { ok: false, ...base, code: refusal.code, reason: refusal.detail };
  }
}
