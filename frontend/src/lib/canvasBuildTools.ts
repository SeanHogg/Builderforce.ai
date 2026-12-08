/**
 * The canvas's BUILD vocabulary — creating, reading, searching and editing the
 * code behind a Builder object, from the board.
 *
 * ── THE GAP THIS CLOSES ─────────────────────────────────────────────────────
 * The canvas advertised 60 `canvas_*` tools and not one of them touched a file,
 * a build, or a line of code. The code actions (`create_file`,
 * `apply_code_to_active_file`) were registered by `<BuilderWorkspace>` itself,
 * so they existed ONLY while a Builder panel happened to be open on a bound
 * project. "Build me an app", typed at the canvas prompt — the front door — had
 * no path to code at all unless the person already knew to create a Builder
 * object and open it first.
 *
 * Worse, the two actions that did exist were blind and blunt: no list, no read,
 * no search, and every write was a WHOLE FILE. The model's entire view of a
 * project was the open file, truncated to 4 000 characters, so the second prompt
 * against a multi-file app was authored without knowledge of what the first one
 * had built.
 *
 * ── WHY THESE NAMES ─────────────────────────────────────────────────────────
 * `list_files` / `read_file` / `search_code` / `write_file` / `edit_file` is the
 * vocabulary the CLOUD runner already advertises (`cloudAgentTools.ts`, under
 * `repo.read` / `repo.search` / `repo.write` / `repo.edit`), and it is a good
 * vocabulary — models are fluent in it. These are the same verbs behind the
 * `canvas_` prefix every canvas tool carries, so one model reads one set of
 * habits across both surfaces. The prefix is not decoration: the guest boundary
 * in `packages/creation-canvas-contract` is drawn over `canvas_*` names, and a
 * tool that reaches a tenant's workspace must be classifiable there.
 *
 * ── WHY A MODULE AND NOT MORE OF CreationCanvas.tsx ─────────────────────────
 * The canvas component is already ~9 700 lines with one ~3 700-line `useMemo`
 * holding every action inline. Adding seven more there would be the cheapest
 * thing to write and the most expensive thing to own. These are pure functions
 * over an injected context, so they are unit-testable without React, a canvas,
 * or an in-browser runtime.
 *
 * ── THE ONE RULE ────────────────────────────────────────────────────────────
 * Every write goes through {@link validateFileContentForPath}, the SAME guard
 * the workspace's own editor uses. A model writing CSS into `package.json` broke
 * Run in a way that took a long time to diagnose; there is exactly one place
 * that decision is made and this is not a second one.
 */

import { MODALITIES } from '@/lib/modality';
import { listAgentTeamParts, listKitOptions, listStarterKits } from '@builderforce/ide-templates/kits';
import { LAUNCH_TEAM_NEXT } from '@/lib/workforce/workforceFlow';
import { canvasAgentTeamAction } from '@/lib/canvasAgentTeamTool';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { canvasBuildCommandActions } from '@/lib/canvasBuildCommandAction';
import { canvasReadBuildFileAction } from '@/lib/canvasBuildReads';
import { canvasReadPreviewConsoleAction } from '@/lib/canvasPreviewConsoleAction';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { BUILDABLE_MODALITIES, appModalityFor, hasCodeWorkspace, workspacePathArg, resolveCanvasBuild, buildWorkspaceHelpers } from '@/lib/canvasBuildContext';
import type { CanvasBuildToolsContext } from '@/lib/canvasBuildContext';
import { canvasBuildFileActions } from '@/lib/canvasBuildFileActions';
import { canvasBuildHistoryActions } from '@/lib/canvasBuildHistoryActions';

// The vocabulary's public surface stays here; its parts live beside it.
export {
  BUILDABLE_MODALITIES, NO_HISTORY, appModalityFor, hasCodeWorkspace,
  resolveCanvasBuild, searchWorkspaceFiles, summarizeWorkspace, workspacePathArg,
} from '@/lib/canvasBuildContext';
export type { BoundCanvasBuild, CanvasBuildToolsContext } from '@/lib/canvasBuildContext';
export { MAX_READ_CHARS, MAX_READ_FILES } from '@/lib/canvasBuildReads';
export {
  CANVAS_BUILD_FILE_WRITE_TOOLS, CANVAS_BUILD_TOOLS, CANVAS_BUILD_TOOL_NAMES, CANVAS_BUILD_WORKSPACE_WRITE_TOOLS,
} from '@/lib/canvasBuildToolNames';

const starterKitIds = listStarterKits().map(kit => kit.value);
const extraIds = listKitOptions().extras.map(extra => extra.id);
const agentTeamIds = new Set(listAgentTeamParts().map(part => part.id));

/** A build with an agent team: once its run is up, the model launches the team. */
const AGENT_BUILD_NEXT = `The app declares an agent team. Its run starts when the App surface is open and the preview runs; then: ${LAUNCH_TEAM_NEXT}`;

/**
 * The canvas's build actions.
 *
 * Every one resolves its target build through {@link resolveCanvasBuild}, so the
 * "which build?" answer cannot differ between tools, and every write revalidates
 * through the shared content guard.
 */
export function canvasBuildActions(ctx: CanvasBuildToolsContext): BrainAction[] {
  const helpers = buildWorkspaceHelpers(ctx);
  const { workspacePaths } = helpers;
  const files = canvasBuildFileActions(ctx, helpers);

  const create: BrainAction = {
    name: 'canvas_create_build',
    description: 'Create a Builder object and its project on this board. Account boards also support Evermind, fine-tuning and voice studios. Use this the moment the user asks for a website, a web app, or a mobile app — it provisions a seeded starter project (Vite + React for a website, React Native for mobile) that runs in the browser preview and can be published to a real URL. For an AI agent team / workforce app use kitId "growth-workforce" (or add a team to an existing build with canvas_add_agent_team). After it returns, author the app with canvas_write_build_file / canvas_edit_build_file. Do NOT describe an app in a document object when the user asked for a working one.',
    mutates: true,
    parameters: {
      type: 'object', required: ['title', 'modality'], additionalProperties: false,
      properties: {
        title: { type: 'string', description: 'Short product name, e.g. "Recipe Box".' },
        kitId: {
          type: 'string', enum: starterKitIds,
          description: "For a designer workspace, select a starter kit to seed its framework, backend and application manifest. kitId 'growth-workforce' or 'agents' creates an app that is an AI agent team (agents only, no frontend).",
        },
        extras: {
          type: 'array', items: { type: 'string', enum: extraIds },
          description: "Optional parts added to the kit, e.g. extras: ['growth-workforce'] gives the app an AI agent team. Needs kitId.",
        },
        modality: {
          type: 'string',
          enum: ctx.durableProjects ? MODALITIES.map(entry => entry.id) : [...BUILDABLE_MODALITIES],
          description: 'designer = a website or web app; mobile = a React Native phone app; webmobile = both. Account projects also support evermind, finetune and voice.',
        },
      },
    },
    run: async (raw: unknown) => {
      const args = raw as { title?: unknown; modality?: unknown; kitId?: unknown; extras?: unknown };
      const title = typeof args.title === 'string' ? args.title.trim() : '';
      if (!title) return { error: 'A title is required.' };
      const modality = appModalityFor(args.modality, true);
      const code = hasCodeWorkspace(modality);
      if (!code && !ctx.durableProjects) return { requiresAccount: true, error: 'Save this board to an account to create a studio project.' };
      const { kitId, extras } = args;
      if (kitId !== undefined && (typeof kitId !== 'string' || !starterKitIds.includes(kitId))) {
        return { error: 'Choose a starter kit from the kitId options.' };
      }
      if (extras !== undefined && (!Array.isArray(extras) || extras.some(extra => typeof extra !== 'string' || !extraIds.includes(extra)))) {
        return { error: 'Choose extras from the extras options.' };
      }
      const extraList = (extras as string[] | undefined) ?? [];
      if (extraList.length && !kitId) return { error: 'extras are added to a starter kit: pass kitId too (kitId "growth-workforce" alone creates an AI agent team).' };
      if ((kitId || extraList.length) && args.modality !== 'designer') return { error: 'Starter kits require the designer modality.' };
      try {
        const build = await ctx.createBuild({ title, modality, ...(kitId ? { kitId } : {}), ...(extraList.length ? { extras: extraList } : {}) });
        const paths = code ? await workspacePaths(build.store).catch((): string[] => []) : [];
        return {
          ok: true,
          applied: true,
          object: { id: build.objectId, kind: 'build', title: build.title },
          modality,
          files: paths,
          next: !code ? 'Open the Builder object to use its studio.'
            : [kitId as string | undefined, ...extraList].some(id => id !== undefined && agentTeamIds.has(id)) ? AGENT_BUILD_NEXT
              : 'The workspace is seeded and runnable. Edit the starter files with canvas_edit_build_file (or canvas_write_build_file for a new file) to build what the user asked for.',
        };
      } catch (error) {
        return { error: toolErrorMessage(error, 'The workspace could not be created.') };
      }
    },
  };

  return [
    create,
    canvasAgentTeamAction(ctx, helpers),
    files.list,
    canvasReadBuildFileAction({ builds: () => ctx.builds(), resolve: resolveCanvasBuild, pathArg: workspacePathArg }),
    files.search,
    files.write,
    files.edit,
    ...canvasBuildHistoryActions(ctx, helpers),
    ...canvasBuildCommandActions(ctx, (objectId) => resolveCanvasBuild(ctx.builds(), objectId)),
    canvasReadPreviewConsoleAction((objectId) => resolveCanvasBuild(ctx.builds(), objectId)),
  ];
}
