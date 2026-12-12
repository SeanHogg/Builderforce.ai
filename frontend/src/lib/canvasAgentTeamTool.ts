/**
 * `canvas_add_agent_team` — add an agent team (an AI workforce) to a Builder object's app.
 *
 * The workforce runtime tools (`runtime.workforce_launch|status|assign|stop`) only run agents
 * the app's manifest already declares, and no other tool declares them. This one merges an
 * agent part from the shared kit registry (`addKitPart`, in `@builderforce/ide-templates`)
 * into the build's manifest and files. It refuses rather than clobbers, and the same
 * team applied twice is a no-op. On a board with NO build it first creates one from the team's
 * kit (`createBuildFromArgs`, the path `canvas_create_build` runs), reusing a build an earlier
 * call of the same step made but the board has not committed yet (`uncommittedBuilds`).
 *
 * Every file goes through the same provider and content guard as `canvas_write_build_file`
 * (`canvasProvider`), and every file is checked BEFORE the first is written, so a refusal
 * leaves the workspace untouched.
 *
 * WHAT THE MODEL READS BACK, AND WHAT IT MAY REPEAT. The result's `next` field (`RUN_NEXT`) is an instruction to
 * the model and keeps its internal identifiers (`runtime.workforce_launch`, `workspace_application_*`); it ends with
 * `INTERNAL_STEP_SUFFIX`, which tells the model to do the step silently and never name it to the user. Everything
 * the reply may repeat (`error`, `agentModels`) carries no tool identifier: `agentModels` says the agents have no
 * model of their own and use the workspace's default (`AGENT_TEAM_MODEL_NOTE`), so no model is ever invented.
 */

import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { validateFileContentForPath } from '@builderforce/ide-file-contract';
import { CANVAS_AGENT_TEAM_TOOL } from '@builderforce/creation-canvas-contract';
import { MANIFEST_PATH, MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { applyAgentDeclaration, applyAgentTeam, listAgentTeamParts, type ApplyAgentDeclarationInput } from '@builderforce/ide-templates/kits';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { AGENT_TEAM_MODEL_NOTE, manifestInvalidError } from '@/lib/canvasReplyStyleRule';
import { resolveCanvasBuild } from '@/lib/canvasBuildContext';
import { createBuildFromArgs, isCreatedBuild, kitForTeam, uncommittedBuilds } from '@/lib/canvasCreateBuild';
import type { BoundCanvasBuild, BuildWorkspaceHelpers, CanvasBuildToolsContext } from '@/lib/canvasBuildContext';
import { canvasProvider } from '@/lib/canvasBuildFileActions';
import { activeRunFor } from '@/lib/runTarget/activeRun';
import { restartRunForAgents, type RunRestartOutcome } from '@/lib/runTarget/runRestarts';
import { runDeclaresAgents } from '@/lib/workforce/browserWorkforces';
import { LAUNCH_TEAM_NEXT } from '@/lib/workforce/workforceFlow';

const teamIds = listAgentTeamParts().map((part) => part.id);

/** The tool's name, shared with the redirect that points at it. */
export const AGENT_TEAM_TOOL = CANVAS_AGENT_TEAM_TOOL;

/** The app's name when the model gives none and the board has no build yet. */
const DEFAULT_WORKFORCE_TITLE = 'Agent workforce';

/** What the run did about the team, and the model's next step from there. */
export const RUN_NEXT: Record<RunRestartOutcome | 'current', string> = {
  current: LAUNCH_TEAM_NEXT,
  restarted: `The app's run was restarted so it declares the team. ${LAUNCH_TEAM_NEXT}`,
  'not-running': `The app's run starts when its App surface is open and the preview runs. Then: ${LAUNCH_TEAM_NEXT}`,
  failed: `The app's run could not be restarted: restart it (the App surface's Run control; in the IDE workspace_application_stop then workspace_application_start), then: ${LAUNCH_TEAM_NEXT}`,
};

/**
 * A run started before the manifest declared the team has no workforce host: restart it. A manifest left as it was
 * needs no restart when the running run already declares the agents. Every run this tab holds (the App surface's or
 * the preview's) is registered for restart; `failed` is a restart that did not bring the run back.
 */
async function runForTeam(projectId: string, manifestChanged: boolean): Promise<{ run: RunRestartOutcome | 'current'; next: string }> {
  const held = activeRunFor(projectId);
  if (held && !manifestChanged && runDeclaresAgents(held.session)) return { run: 'current', next: RUN_NEXT.current };
  const run = await restartRunForAgents(projectId);
  return { run, next: RUN_NEXT[run] };
}

/** What the app's files detect as (`/launch`'s own detection, so its services are kept); undefined when nothing is recognised. */
async function detectedManifest(files: Record<string, string>): Promise<Record<string, unknown> | undefined> {
  const { detectManifest } = await import('@builderforce/app-detect');
  const detected = detectManifest(new Map(Object.entries(files)));
  return detected.recognised ? detected.manifest as unknown as Record<string, unknown> : undefined;
}

/** A manifest agent id: the runtime schema's key rule (core `manifest/schema.ts` `ID_PATTERN`). */
const AGENT_ID = /^[A-Za-z][A-Za-z0-9_-]*$/;

/**
 * The `agent` argument as a single-agent team (decision 3: an agent added on a board with an app is a manifest
 * agent), or an error the model can act on; undefined when the call adds a team.
 */
export function singleAgentArg(raw: unknown): Pick<ApplyAgentDeclarationInput, 'agentId' | 'declaration' | 'brief'> | { error: string } | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) return { error: 'Pass `agent` as an object with an `id` and a `role`.' };
  const agent = raw as { id?: unknown; role?: unknown; brief?: unknown; tools?: unknown };
  const agentId = typeof agent.id === 'string' ? agent.id.trim() : '';
  if (!AGENT_ID.test(agentId)) return { error: 'Give the agent an `id` of letters, digits, "-" or "_", starting with a letter.' };
  const role = typeof agent.role === 'string' ? agent.role.trim() : '';
  if (!role) return { error: 'Give the agent a `role`: what it does, in one line.' };
  const tools = Array.isArray(agent.tools) ? agent.tools.filter((tool): tool is string => typeof tool === 'string' && !!tool.trim()) : [];
  const brief = typeof agent.brief === 'string' && agent.brief.trim() ? agent.brief : undefined;
  return { agentId, declaration: { role, tools }, ...(brief ? { brief } : {}) };
}

/** The tool, plus a note on the turn when it fails: the workforce redirect steps aside for a tool that cannot do the job (`workforceToolRedirect`). */
export function canvasAgentTeamAction(ctx: CanvasBuildToolsContext, helpers: BuildWorkspaceHelpers): BrainAction {
  const action = agentTeamAction(ctx, helpers);
  return {
    ...action,
    run: async (raw: unknown) => {
      const result = await action.run(raw as never);
      const error = result && typeof result === 'object' ? (result as { error?: unknown }).error : undefined;
      if (typeof error === 'string') ctx.turnScope?.()?.failedTools.set(AGENT_TEAM_TOOL, error);
      return result;
    },
  };
}

function agentTeamAction(ctx: CanvasBuildToolsContext, helpers: BuildWorkspaceHelpers): BrainAction {
  return {
    name: CANVAS_AGENT_TEAM_TOOL,
    description: "THE tool to create an agent team, an AI workforce, or agents, in ONE call: it declares the team's agents in the app's manifest and writes their instruction files into the build's workspace. Use it whenever the user asks for an agent workforce, AI workforce, agent team, team of agents, or agents (never hand-build agent cards). The board needs NO build first: with none, this creates the app from the team's starter kit itself (title optional) and returns the created build and the agents in one result. It restarts the app's running run so the run declares the team. After it returns, start the team with runtime.workforce_launch (start: true); a person must then accept the grants before anything runs. To add ONE agent to an app the board already has, pass `agent` instead of `team`: it is declared in the app's manifest the same way.",
    mutates: true,
    parameters: {
      type: 'object', additionalProperties: false,
      properties: {
        team: { type: 'string', enum: teamIds, description: 'Which agent team to add. Omit when adding ONE agent with `agent`.' },
        agent: {
          type: 'object', required: ['id', 'role'], additionalProperties: false,
          description: 'ONE agent to add to the app instead of a team (a single-agent team): only on a board that already has an app.',
          properties: {
            id: { type: 'string', description: 'The agent id, e.g. "support" (letters, digits, "-" or "_"; no spaces).' },
            role: { type: 'string', description: 'What the agent does, one line.' },
            brief: { type: 'string', description: "The agent's instructions (markdown); written to its brief file." },
            tools: { type: 'array', items: { type: 'string' }, description: 'Environment tool keys it may use, e.g. "env.fs.read".' },
          },
        },
        objectId: { type: 'string', description: 'Builder object id. Omit when the board has one or none.' },
        title: { type: 'string', description: 'Name for the app created when the board has no build yet, e.g. "Growth workforce". Ignored when a build exists.' },
      },
    },
    run: async (raw: unknown) => {
      const args = raw as { team?: unknown; agent?: unknown; objectId?: unknown; title?: unknown };
      const single = singleAgentArg(args.agent);
      if (single && 'error' in single) return single;
      const team = single ? single.agentId : typeof args.team === 'string' ? args.team : '';
      if (!single && !teamIds.includes(team)) return { error: 'Choose a team from the team options.' };
      // No build yet: create it with the team's kit (the path `canvas_create_build` runs), then add the team to it.
      let created: Record<string, unknown> | undefined;
      let build: BoundCanvasBuild;
      const boardBuilds = [...ctx.builds(), ...await uncommittedBuilds(ctx)];
      // One agent joins an app that exists; with none it stays an agent card (`canvas_add_object`).
      if (single && !boardBuilds.length) return { error: 'This board has no app to add the agent to: add it as an agent card instead.' };
      if (!boardBuilds.length && !(typeof args.objectId === 'string' && args.objectId.trim())) {
        const title = typeof args.title === 'string' && args.title.trim() ? args.title : DEFAULT_WORKFORCE_TITLE;
        const outcome = await createBuildFromArgs(ctx, helpers, { title, modality: 'designer', ...kitForTeam(team) }, { byTitle: false });
        if (!isCreatedBuild(outcome)) return outcome;
        ({ build, result: created } = outcome);
      } else {
        const resolved = resolveCanvasBuild(boardBuilds, args.objectId);
        if ('error' in resolved) return resolved;
        build = resolved.build;
      }
      const createdPart = created ? { createdBuild: { object: created.object, files: created.files } } : {};
      try {
        const { files } = await helpers.workspaceFiles(build.store);
        const existingFiles: Record<string, string> = Object.fromEntries(files.map((file) => [file.path, file.content]));
        const manifestPath = MANIFEST_READ_PATHS.find((path) => existingFiles[path] !== undefined);
        // No manifest: the base is what the app's files detect as (its services kept), else a minimal v1 manifest.
        const baseManifest = manifestPath ? undefined : await detectedManifest(existingFiles) ?? { version: 1, name: build.title, services: {} };

        const target = {
          manifestText: manifestPath ? existingFiles[manifestPath] : undefined,
          ...(baseManifest ? { baseManifest } : {}),
          existingFiles,
        };
        const result = single ? applyAgentDeclaration({ ...target, ...single }) : applyAgentTeam({ ...target, team });
        const path = manifestPath ?? MANIFEST_PATH;
        if (result.invalidManifest) return { error: manifestInvalidError(path) };
        if (result.issues.length) return { error: `The ${team} team conflicts with this app.`, issues: result.issues };

        const { agents, unchanged } = result;
        const projectId = build.store.id;
        if (unchanged) {
          return { ok: true, applied: false, team, agents, agentModels: AGENT_TEAM_MODEL_NOTE, written: [], unchanged: true, projectId, ...createdPart, ...await runForTeam(String(projectId), false) };
        }

        const toWrite: Array<[string, string]> = [...Object.entries(result.writes), ...(result.manifestText !== undefined ? [[path, result.manifestText] as [string, string]] : [])];
        for (const [filePath, content] of toWrite) {
          const valid = validateFileContentForPath(filePath, content);
          if (!valid.ok) return { error: `"${filePath}" was refused: ${valid.reason}`, issues: [] };
        }
        const provider = canvasProvider(build.store);
        const written: string[] = [];
        for (const [filePath, content] of toWrite) {
          const write = await provider.caps.repoWrite.writeFile(filePath, content);
          if (!write.ok) return { error: write.error || `"${filePath}" could not be written.`, written };
          written.push(filePath);
          await helpers.committed(build, filePath, content);
        }
        return { ok: true, applied: true, team, agents, agentModels: AGENT_TEAM_MODEL_NOTE, written, unchanged: false, projectId, ...createdPart, ...await runForTeam(String(projectId), result.manifestText !== undefined) };
      } catch (error) {
        return { error: toolErrorMessage(error, 'The agent team could not be added.'), ...createdPart };
      }
    },
  };
}
