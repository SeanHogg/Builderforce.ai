/**
 * `canvas_add_agent_team` — add an agent team (an AI workforce) to a Builder object's app.
 *
 * The workforce runtime tools (`runtime.workforce_launch|status|assign|stop`) only run agents
 * the app's manifest already declares, and no other tool declares them. This one merges an
 * agent part from the shared kit registry (`addKitPart`, in `@builderforce/ide-templates`)
 * into the build's EXISTING manifest and files. It refuses rather than clobbers, and the same
 * team applied twice is a no-op.
 *
 * Every file goes through the same provider and content guard as `canvas_write_build_file`
 * (`canvasProvider`), and every file is checked BEFORE the first is written, so a refusal
 * leaves the workspace untouched.
 */

import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { validateFileContentForPath } from '@builderforce/ide-file-contract';
import { MANIFEST_PATH, MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { applyAgentTeam, listAgentTeamParts } from '@builderforce/ide-templates/kits';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { resolveCanvasBuild } from '@/lib/canvasBuildContext';
import type { BuildWorkspaceHelpers, CanvasBuildToolsContext } from '@/lib/canvasBuildContext';
import { canvasProvider } from '@/lib/canvasBuildFileActions';

const teamIds = listAgentTeamParts().map((part) => part.id);

const WORKFORCE_NEXT = "Call runtime.workforce_launch with this result's projectId to start the team in the Agent World.";

/** What the app's files detect as (`/launch`'s own detection, so its services are kept); undefined when nothing is recognised. */
async function detectedManifest(files: Record<string, string>): Promise<Record<string, unknown> | undefined> {
  const { detectManifest } = await import('@builderforce/app-detect');
  const detected = detectManifest(new Map(Object.entries(files)));
  return detected.recognised ? detected.manifest as unknown as Record<string, unknown> : undefined;
}

export function canvasAgentTeamAction(ctx: CanvasBuildToolsContext, helpers: BuildWorkspaceHelpers): BrainAction {
  return {
    name: 'canvas_add_agent_team',
    description: "THE tool to create an agent team, an AI workforce, or agents inside the app's container: it declares the team's agents in the app's manifest and writes their instruction files into the build's workspace. Use it whenever the user asks for an agent team, a workforce, or agents for an app that already exists. If the board has no build yet, call canvas_create_build with kitId set to the team instead. After it returns, start the team with runtime.workforce_launch.",
    mutates: true,
    parameters: {
      type: 'object', required: ['team'], additionalProperties: false,
      properties: {
        team: { type: 'string', enum: teamIds, description: 'Which agent team to add.' },
        objectId: { type: 'string', description: 'Builder object id. Omit when the board has one.' },
      },
    },
    run: async (raw: unknown) => {
      const args = raw as { team?: unknown; objectId?: unknown };
      const team = typeof args.team === 'string' ? args.team : '';
      if (!teamIds.includes(team)) return { error: 'Choose a team from the team options.' };
      const resolved = resolveCanvasBuild(ctx.builds(), args.objectId);
      if ('error' in resolved) return resolved;
      const { build } = resolved;
      try {
        const { files } = await helpers.workspaceFiles(build.store);
        const existingFiles: Record<string, string> = Object.fromEntries(files.map((file) => [file.path, file.content]));
        const manifestPath = MANIFEST_READ_PATHS.find((path) => existingFiles[path] !== undefined);
        // No manifest: the base is what the app's files detect as (its services kept), else a minimal v1 manifest.
        const baseManifest = manifestPath ? undefined : await detectedManifest(existingFiles) ?? { version: 1, name: build.title, services: {} };

        const result = applyAgentTeam({
          manifestText: manifestPath ? existingFiles[manifestPath] : undefined,
          ...(baseManifest ? { baseManifest } : {}),
          existingFiles,
          team,
        });
        const path = manifestPath ?? MANIFEST_PATH;
        if (result.invalidManifest) return { error: `${path} is not a valid JSON object. Fix it with canvas_edit_build_file first.` };
        if (result.issues.length) return { error: `The ${team} team conflicts with this app.`, issues: result.issues };

        const { agents, unchanged } = result;
        const projectId = build.store.id;
        if (unchanged) {
          return { ok: true, applied: false, team, agents, written: [], unchanged: true, projectId, next: WORKFORCE_NEXT };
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
        return { ok: true, applied: true, team, agents, written, unchanged: false, projectId, next: WORKFORCE_NEXT };
      } catch (error) {
        return { error: toolErrorMessage(error, 'The agent team could not be added.') };
      }
    },
  };
}
