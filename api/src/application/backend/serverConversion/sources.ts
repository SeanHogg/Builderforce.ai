/**
 * Which workspace files detection reads (M4) — a server is a handful of files, so
 * detection is budgeted to find them without reading the whole app's UI.
 *
 *   1. `serverCandidates` — from the LISTING alone (no reads): server-language code
 *      files only (no `.tsx`/`.jsx`), outside build output and frontend folders,
 *      server-looking paths first, until a total BYTE budget is spent. This list is
 *      also what the plan cache is keyed by.
 *   2. `serverSources` — from the files read: only those that mention a server
 *      framework (`express`, `hono`, `createServer`), plus every project file those
 *      import, transitively (a route module's helper). Only these are parsed.
 */

import { readWorkspaceFile, type WorkspaceEntry as WorkspaceFileInfo } from '../../ide/workspaceStore';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { importSpecifiers, resolveSpecifier, type PathAlias, type SourceFile } from './detectHelpers';

/** The project configs whose `compilerOptions.paths` detection resolves imports through (H2). */
export const PATH_CONFIG_FILES = ['tsconfig.json', 'jsconfig.json'] as const;

/** A JSONC document (comments, trailing commas) as plain JSON: comments are cut outside strings only. */
function plainJson(raw: string): string {
  let out = '';
  for (let i = 0, inString = false; i < raw.length; i++) {
    const c = raw[i]!;
    if (inString) {
      out += c;
      if (c === '\\') out += raw[++i] ?? '';
      else if (c === '"') inString = false;
    } else if (c === '"') { inString = true; out += c; }
    else if (c === '/' && raw[i + 1] === '/') while (i < raw.length && raw[i] !== '\n') i++;
    else if (c === '/' && raw[i + 1] === '*') { i = raw.indexOf('*/', i + 2); if (i < 0) break; i++; }
    else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

/**
 * The `paths` aliases of a tsconfig/jsconfig, relative to the project root (`baseUrl`
 * honoured): `"@/*": ["./src/*"]` → `{ prefix: '@/', targets: ['src/'] }`. Throws on a
 * document that is not JSON(C) — the caller reports it.
 */
export function pathAliasesOf(raw: string): PathAlias[] {
  const options = (JSON.parse(plainJson(raw)) as { compilerOptions?: { baseUrl?: string; paths?: Record<string, unknown> } })?.compilerOptions ?? {};
  const clean = (p: string) => p.replace(/^(\.\/)+/, '').replace(/^\.$/, '');
  const base = clean(options.baseUrl ?? '.').replace(/([^/])$/, '$1/');
  return Object.entries(options.paths ?? {}).flatMap(([key, targets]) => {
    if (!Array.isArray(targets)) return [];
    const exact = !key.endsWith('*');
    const strip = (p: string) => (exact ? p : p.replace(/\*$/, ''));
    return [{ prefix: strip(key), exact, targets: targets.filter((t): t is string => typeof t === 'string').map((t) => `${base}${clean(strip(t))}`) }];
  });
}

const CODE_FILE_RE = /\.(ts|mts|cts|js|mjs|cjs)$/;
const TEST_FILE_RE = /\.(test|spec)\.[cm]?[jt]s$/;
/** Build output, tooling state, the canvas itself, and the usual homes of a frontend. */
const SKIP_SEGMENT_RE =
  /(^|\/)(node_modules|dist|build|out|coverage|\.next|\.git|\.builderforce|handlers|components|pages|public|client|frontend|static|assets|styles|hooks|views|ui)\//;
/** Paths a server usually lives at — read first, so the budget is spent on them. */
const SERVER_PATH_RE = /(^|\/)(server|api|routes?|backend|index|main|app)([./]|$)/;
const SERVER_HINT_RE = /\b(express|hono|createServer)\b/;

const MAX_FILE_BYTES = 256 * 1024;
/** Total bytes one detection may read. */
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
const READ_BATCH = 25;

const depth = (path: string): number => path.split('/').length;

/** The files worth reading, in the order they are read, within the byte budget. */
export function serverCandidates(listing: readonly WorkspaceFileInfo[]): WorkspaceFileInfo[] {
  const eligible = listing
    .filter((f) => CODE_FILE_RE.test(f.path) && !TEST_FILE_RE.test(f.path) && !SKIP_SEGMENT_RE.test(f.path))
    .filter((f) => f.size > 0 && f.size <= MAX_FILE_BYTES)
    .sort((a, b) => {
      const hint = Number(SERVER_PATH_RE.test(b.path)) - Number(SERVER_PATH_RE.test(a.path));
      if (hint !== 0) return hint;
      const d = depth(a.path) - depth(b.path);
      return d !== 0 ? d : a.path < b.path ? -1 : 1;
    });
  const out: WorkspaceFileInfo[] = [];
  let spent = 0;
  for (const file of eligible) {
    if (spent + file.size > MAX_TOTAL_BYTES) continue;
    spent += file.size;
    out.push(file);
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * Code files in the listing that detection does NOT read (round 6, L3): a guard imported
 * from one cannot be hashed, so its routes are opaque. Which files these are is part of
 * the plan's cache key — creating or deleting one can change the plan.
 */
export function unreadCodePaths(listing: readonly WorkspaceFileInfo[], candidates: readonly WorkspaceFileInfo[]): string[] {
  const read = new Set(candidates.map((f) => f.path));
  return listing.map((f) => f.path).filter((p) => /\.[cm]?[jt]sx?$/.test(p) && !read.has(p)).sort();
}

/** The files that are part of a server: those naming a framework, and what they import (through path aliases too). */
export function serverSources(files: readonly SourceFile[], aliases: readonly PathAlias[] = []): SourceFile[] {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const known = new Set(byPath.keys());
  const keep = new Set<string>();
  const queue = files.filter((f) => SERVER_HINT_RE.test(f.source)).map((f) => f.path);
  // A separate entry point can import, mount or serve a default-exported app.
  // Inspect its imports even when it doesn't import the framework directly.
  if (queue.length) for (const f of files) {
    if (/\b(?:import|require|export\s+(?:\*|\{)[^;]*?\bfrom)\b/.test(f.source)) queue.push(f.path);
  }
  while (queue.length > 0) {
    const path = queue.pop()!;
    if (keep.has(path)) continue;
    keep.add(path);
    for (const specifier of importSpecifiers(byPath.get(path)!.source)) {
      const target = resolveSpecifier(path, specifier, known, aliases);
      if (target && !keep.has(target)) queue.push(target);
    }
  }
  return files.filter((f) => keep.has(f.path));
}

/** The path aliases of the project's root configs. A config that cannot be read as JSON(C) is reported and contributes none. */
export async function readPathAliases(bucket: R2Bucket, projectId: number, paths: readonly string[]): Promise<PathAlias[]> {
  const aliases: PathAlias[] = [];
  for (const path of paths) {
    const raw = await readWorkspaceFile(bucket, projectId, path);
    if (raw === null) continue;
    try {
      aliases.push(...pathAliasesOf(raw));
    } catch (error) {
      // No aliases from it: imports through them stay unresolved, and detection trusts only served roots (H2).
      reportCaughtError(error, { source: 'application/backend/serverConversion/sources.ts', operation: 'readPathAliases', context: { projectId, path } });
    }
  }
  return aliases;
}

/** Read the candidates, in batches. A file deleted since it was listed is skipped. */
export async function readSources(bucket: R2Bucket, projectId: number, paths: readonly string[]): Promise<SourceFile[]> {
  const files: SourceFile[] = [];
  for (let i = 0; i < paths.length; i += READ_BATCH) {
    const batch = await Promise.all(
      paths.slice(i, i + READ_BATCH).map(async (path) => ({ path, source: await readWorkspaceFile(bucket, projectId, path) })),
    );
    for (const f of batch) if (f.source !== null) files.push({ path: f.path, source: f.source });
  }
  return files;
}
