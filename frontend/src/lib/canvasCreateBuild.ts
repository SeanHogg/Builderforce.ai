/**
 * The one way a Builder object and its workspace get created from a tool call.
 *
 * `canvas_create_build` runs it for any request; `canvas_add_agent_team` runs it with the
 * team's kit when the board has no build yet, so "create an agent workforce" is ONE call
 * instead of a create-then-add pair the model skipped in favour of hand-built agent cards.
 */

import { listAgentTeamParts, listKitOptions, listStarterKits } from '@builderforce/ide-templates/kits';
import { LAUNCH_TEAM_NEXT } from '@/lib/workforce/workforceFlow';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { appModalityFor, hasCodeWorkspace } from '@/lib/canvasBuildContext';
import type { BoundCanvasBuild, BuildWorkspaceHelpers, CanvasBuildToolsContext } from '@/lib/canvasBuildContext';

export const starterKitIds = listStarterKits().map(kit => kit.value);
export const extraIds = listKitOptions().extras.map(extra => extra.id);
const agentTeamIds = new Set(listAgentTeamParts().map(part => part.id));

/** A build with an agent team: once its run is up, the model launches the team. */
const AGENT_BUILD_NEXT = `The app declares an agent team. Its run starts when the App surface is open and the preview runs; then: ${LAUNCH_TEAM_NEXT}`;

/** The kit (and extras) that give a new app the named agent team. */
export function kitForTeam(team: string): { kitId: string; extras: string[] } {
  if (starterKitIds.includes(team)) return { kitId: team, extras: [] };
  return { kitId: 'growth-workforce', extras: extraIds.includes(team) ? [team] : [] };
}

export type CreatedBuild = { build: BoundCanvasBuild; result: Record<string, unknown> };

export type CreateBuildOutcome =
  | CreatedBuild
  | { error: string; [key: string]: unknown };

/** Narrow an outcome to a created build (the error variant's index signature defeats `'build' in`). */
export function isCreatedBuild(outcome: CreateBuildOutcome): outcome is CreatedBuild {
  return !('error' in outcome);
}

/** Validate the arguments, provision the workspace and describe it. */
export async function createBuildFromArgs(
  ctx: CanvasBuildToolsContext,
  helpers: Pick<BuildWorkspaceHelpers, 'workspacePaths'>,
  raw: unknown,
  options: { byTitle?: boolean } = {},
): Promise<CreateBuildOutcome> {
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
  // The title is part of the request for a build the user asked for by name ("Site A" and "Site B" are two apps);
  // a team has ONE build, so the team tool dedupes without it.
  const titleKey = options.byTitle === false ? null : title.toLowerCase().replace(/\s+/g, ' ');
  const signature = JSON.stringify([modality, kitId ?? null, extraList, titleKey]);
  const pending = pendingCreations(ctx);
  // THE BOARD'S build list is a layout-effect ref: inside one step it does not yet hold a build
  // an earlier call of the same step just made. Reuse that build rather than make a twin.
  const earlier = pending.get(signature);
  if (earlier) {
    const reused = await earlier;
    if (isCreatedBuild(reused) && !ctx.builds().some((candidate) => candidate.objectId === reused.build.objectId)) {
      return { build: reused.build, result: { ...reused.result, reused: true } };
    }
  }
  const provisioning = (async (): Promise<CreateBuildOutcome> => {
    try {
      const build = await ctx.createBuild({ title, modality, ...(kitId ? { kitId } : {}), ...(extraList.length ? { extras: extraList } : {}) });
      const paths = code ? await helpers.workspacePaths(build.store).catch((): string[] => []) : [];
      return {
        build,
        result: {
          ok: true,
          applied: true,
          object: { id: build.objectId, kind: 'build', title: build.title },
          modality,
          files: paths,
          next: !code ? 'Open the Builder object to use its studio.'
            : [kitId as string | undefined, ...extraList].some(id => id !== undefined && agentTeamIds.has(id)) ? AGENT_BUILD_NEXT
              : 'The workspace is seeded and runnable. Edit the starter files with canvas_edit_build_file (or canvas_write_build_file for a new file) to build what the user asked for.',
        },
      };
    } catch (error) {
      return { error: toolErrorMessage(error, 'The workspace could not be created.') };
    }
  })();
  pending.set(signature, provisioning);
  const outcome = await provisioning;
  if (!isCreatedBuild(outcome)) pending.delete(signature);
  return outcome;
}

/**
 * Creations THIS TURN started, by request signature: the synchronous record that makes creation
 * idempotent within a step. It lives on the turn's scope, so it dies with the turn: a build
 * deleted or rejected afterwards is never reused. With no turn (no scope) nothing is recorded.
 */
function pendingCreations(ctx: CanvasBuildToolsContext): Map<string, Promise<CreateBuildOutcome>> {
  return (ctx.turnScope?.()?.creations ?? new Map()) as Map<string, Promise<CreateBuildOutcome>>;
}

/**
 * Builds this turn created that the board's build list does not hold yet. An entry the list now
 * holds is dropped: from then on `ctx.builds()` is the source of truth.
 */
export async function uncommittedBuilds(ctx: CanvasBuildToolsContext): Promise<BoundCanvasBuild[]> {
  const committed = new Set(ctx.builds().map((build) => build.objectId));
  const pending = pendingCreations(ctx);
  const uncommitted: BoundCanvasBuild[] = [];
  for (const [signature, creation] of [...pending.entries()]) {
    const outcome = await creation;
    if (!isCreatedBuild(outcome)) continue;
    if (committed.has(outcome.build.objectId)) pending.delete(signature);
    else uncommitted.push(outcome.build);
  }
  return uncommitted;
}

