/**
 * The BROWSER executor of the workforce tools (`runtime.workforce_*`, the shared `RUNTIME_TOOLS` contract): `/launch`
 * for an agent. Answered in the tab that holds the browser run (`browserRuntimeTools` routes here), over this tab's
 * workforces (`browserWorkforces`). Every refusal carries a stable `code` from the contract.
 *
 * There is deliberately no approve tool: under the manifest's autonomy a pending action waits for a PERSON in the
 * Agent World, and `status` only reports what waits.
 */
import {
  WORKFORCE_AGENT_ID_MAX_LENGTH,
  WORKFORCE_NO_MODEL,
  WORKFORCE_NOT_DECLARED,
  WORKFORCE_NOT_LAUNCHED,
  WORKFORCE_TASK_MAX_LENGTH,
  type RuntimeToolId,
} from '@builderforce/creation-canvas-contract';
import { advertisedToolName } from '@builderforce/agent-tools';
import {
  GRANTS_DECLINED_MESSAGE, GRANTS_FAILED_MESSAGE, GRANTS_PENDING_MESSAGE, declaresAgents, workforceStatus, type WorkforceManifest,
} from '@builderforce/agent-workforce';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import type { ActiveRun } from '@/lib/runTarget/activeRun';
import { restartableRunFor } from '@/lib/runTarget/runRestarts';
import { launchWorkforce, stopWorkforce, workforceFor, type LaunchedWorkforce } from './browserWorkforces';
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

const text = (value: unknown, max: number): string | undefined => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return trimmed && trimmed.length <= max ? trimmed : undefined;
};

/** The workforce launched in THIS run (a workforce of an earlier run of the project is not this run's). */
function current(run: ActiveRun): LaunchedWorkforce | undefined {
  const held = workforceFor(run.projectId);
  return held?.session === run.session ? held : undefined;
}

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

/** The grant review's decision (AVR-16), and while it waits, what the model must tell the person. */
function grantsOf(held: LaunchedWorkforce): Json {
  const state = held.grants?.state();
  if (!state) return {};
  return { grants: state, ...(state === 'pending' ? { grantsNote: GRANTS_REVIEW_NOTE } : {}) };
}

const statusOf = (held: LaunchedWorkforce): Json => ({ ok: true, ...base, ...workforceStatus(held.org, held.workforce), ...grantsOf(held) });

export type WorkforceToolId = Extract<RuntimeToolId, `runtime.workforce_${string}`>;

export async function runWorkforceTool(run: ActiveRun, tool: WorkforceToolId, args: Json): Promise<Json> {
  switch (tool) {
    case 'runtime.workforce_launch': {
      const launched = await launchWorkforce(run.projectId, run.session);
      if (!launched.ok) {
        if (launched.code === 'no-model') return NO_MODEL;
        return await manifestNowDeclaresAgents(run.projectId) ? RUN_PREDATES_AGENTS : NOT_DECLARED;
      }
      const { launched: held, already } = launched;
      let kickedOff: Json | undefined;
      const gate = held.grants;
      if (args.start === true && gate && !gate.active()) {
        // AVR-16: the world is launched, the agents wait for a person to accept the grants; the start follows the Accept.
        if (gate.state() === 'declined' || gate.state() === 'failed') {
          kickedOff = { error: gate.state() === 'failed' ? GRANTS_FAILED_MESSAGE : GRANTS_DECLINED_MESSAGE };
        } else {
          void gate.activated().then((accepted) => {
            if (accepted && held.workforce.assignments().length === 0) held.workforce.kickoff();
          });
          kickedOff = { waiting: GRANTS_PENDING_MESSAGE };
        }
      } else if (args.start === true && held.workforce.assignments().length === 0) {
        const kickoff = held.workforce.kickoff();
        kickedOff = kickoff.ok ? { assignmentId: kickoff.assignmentId } : { error: kickoff.error };
      }
      return { ...statusOf(held), launched: !already, ...(kickedOff ? { kickoff: kickedOff } : {}) };
    }
    case 'runtime.workforce_status': {
      const held = current(run);
      return held ? statusOf(held) : NOT_LAUNCHED;
    }
    case 'runtime.workforce_assign': {
      const held = current(run);
      if (!held) return NOT_LAUNCHED;
      const agentId = text(args.agentId, WORKFORCE_AGENT_ID_MAX_LENGTH);
      const task = text(args.task, WORKFORCE_TASK_MAX_LENGTH);
      if (!agentId || !task) {
        return { ok: false, ...base, code: 'invalid_argument', reason: `Pass \`agentId\` (at most ${WORKFORCE_AGENT_ID_MAX_LENGTH} characters) and \`task\` (at most ${WORKFORCE_TASK_MAX_LENGTH}).` };
      }
      const assigned = held.workforce.assign(agentId, task, 'agent');
      return assigned.ok
        ? { ok: true, ...base, agentId, assignmentId: assigned.assignmentId }
        : { ok: false, ...base, code: 'refused', agentId, reason: assigned.error, ...grantsOf(held) };
    }
    case 'runtime.workforce_stop': {
      if (!current(run)) return NOT_LAUNCHED;
      await stopWorkforce(run.projectId, 'Stopped by an agent.');
      return { ok: true, ...base, stopped: true };
    }
  }
}
