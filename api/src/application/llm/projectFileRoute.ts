/**
 * THE address of a project's workspace files, for every built-in tool that replays the file routes.
 *
 * The routes are declared by `presentation/routes/ideRoutes.ts` and mounted under `/api/ide`. The
 * tools used to spell the path themselves, as `/api/projects/:id/files`, which nothing serves: every
 * read, write, list and delete answered 404, and `app_manifest.add_agent` read that 404 as "this
 * project has no manifest". One builder, so the tools cannot disagree with the mount again.
 */
import { validateWorkspacePath } from '@builderforce/workspace-path';
import { ReplayRouteError, replayRoute, type BuiltinCtx } from './builtinToolContext';

/** An argument refused before the replay, in the shape of the 400 the route itself would answer. */
function refused(what: string, reason: string): ReplayRouteError {
  const body = { error: reason };
  return new ReplayRouteError(`${what} → 400 ${JSON.stringify(body)}`, 400, body);
}

/** The collection route: `GET` lists the project's files. */
export function projectFilesRoute(projectId: number | string): string {
  return `/api/ide/projects/${projectId}/files`;
}

/**
 * One file's route (`GET` / `PUT` / `DELETE`). Each path segment is encoded; the slashes stay.
 * A path the workspace store would not accept is refused here with the store's own reason, as the
 * 400 the route answers, because URL parsing would otherwise resolve `..` before the route sees it.
 */
export function projectFileRoute(projectId: number | string, path: string): string {
  const valid = validateWorkspacePath(path);
  if (!valid.ok) throw refused('project file path', valid.reason);
  return `${projectFilesRoute(projectId)}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** What the file route answers for a file that does not exist, as opposed to a missing project or route. */
const FILE_ABSENT = 'File not found';

function isAbsentFile(error: unknown): boolean {
  return error instanceof ReplayRouteError
    && error.status === 404
    && (error.body as { error?: unknown } | null)?.error === FILE_ABSENT;
}

/** Read a file's exact text, whatever it holds: JSON is not parsed and an empty file is ''. */
export async function readProjectFile(ctx: BuiltinCtx, projectId: number | string, path: string): Promise<string> {
  return await replayRoute(ctx, 'GET', projectFileRoute(projectId, path), undefined, { rawResponse: true }) as string;
}

/**
 * Write a file's exact text. `content` is a tool argument, so it is checked here: an object would
 * otherwise be stored as "[object Object]". An absent content writes an empty file.
 */
export async function writeProjectFile(ctx: BuiltinCtx, projectId: number | string, path: string, content: unknown): Promise<unknown> {
  const text = content ?? '';
  if (typeof text !== 'string') {
    throw refused('project file content', `content must be the file's exact text (a string), got ${Array.isArray(text) ? 'array' : typeof text}`);
  }
  return replayRoute(ctx, 'PUT', projectFileRoute(projectId, path), undefined, { rawText: text });
}

export type OptionalProjectFile =
  | { found: true; path: string; content: string }
  | { found: false; path: string };

/**
 * Read a file that may not exist: its absence is an answer, not a failure. Only the route's own
 * "File not found" counts; an unknown project, an unmounted route or a refusal still throws.
 */
export async function readOptionalProjectFile(ctx: BuiltinCtx, projectId: number | string, path: string): Promise<OptionalProjectFile> {
  try {
    return { found: true, path, content: await readProjectFile(ctx, projectId, path) };
  } catch (error) {
    if (isAbsentFile(error)) return { found: false, path };
    throw error;
  }
}
