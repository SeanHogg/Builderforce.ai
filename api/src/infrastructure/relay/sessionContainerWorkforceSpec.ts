/**
 * What the session container needs to run a session's workforce itself (WC-G019): the session's APP project and its
 * files (the manifest, and what the agents read), taken from the same workspace store the IDE and the board read —
 * the container is handed them in the run body, so it never loads the production board to find them.
 *
 * A session whose app does not declare agents has no workforce spec: its run stays the board-driven Play it always
 * was (`api/session-container/server.mjs`, the `sessionUrl` path).
 */
import { and, eq } from 'drizzle-orm';
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { declaresAgents, type WorkforceManifest } from '@builderforce/agent-workforce/org';
import type { Env } from '../../env';
import type { Db } from '../database/connection';
import { SESSION_PROJECT_LINK_APP, creationSessionProjectLinks, projects } from '../database/schema';
import { listWorkspaceFiles, readWorkspaceFile } from '../../application/ide/workspaceStore';

/** The caps on what is sent: a run body is one JSON POST into a container, not a repository clone. */
export const WORKFORCE_SPEC_LIMITS = { files: 2_000, fileBytes: 1_000_000, totalBytes: 8_000_000 } as const;

/** Binary assets are not read as text (a text decode would corrupt them, and an agent reads source). */
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|otf|mp[34]|mov|wasm|bin)$/i;
const SKIPPED_DIRS = /(^|\/)(node_modules|\.git)\//;

export interface WorkforceRunSpec {
  projectId: number;
  /** Project-relative path → text. */
  files: Record<string, string>;
}

/**
 * Whether the project's manifest files (`MANIFEST_READ_PATHS`) declare agents — the workforce package's own test
 * (`declaresAgents`, the `./org` subpath: light, no engine). Unreadable ⇒ false.
 */
export function manifestFilesDeclareAgents(files: Readonly<Record<string, string>>): boolean {
  const source = MANIFEST_READ_PATHS.map((path) => files[path]).find((text) => text !== undefined);
  if (source === undefined) return false;
  try {
    const manifest: unknown = JSON.parse(source);
    return typeof manifest === 'object' && manifest !== null && declaresAgents(manifest as WorkforceManifest);
  } catch {
    // An unparseable manifest declares nothing the runtime could launch: the run falls back to the board's Play, whose
    // own diagnostics report the manifest.
    return false;
  }
}

/** The project a session became (link kind `app`), tenant-gated on the project. */
export async function appProjectIdOfSession(db: Db, tenantId: number, sessionId: string): Promise<number | null> {
  const [row] = await db
    .select({ projectId: projects.id })
    .from(creationSessionProjectLinks)
    .innerJoin(projects, eq(projects.id, creationSessionProjectLinks.projectId))
    .where(and(
      eq(creationSessionProjectLinks.sessionId, sessionId),
      eq(creationSessionProjectLinks.linkKind, SESSION_PROJECT_LINK_APP),
      eq(projects.tenantId, tenantId),
    ))
    .limit(1);
  return row?.projectId ?? null;
}

export interface WorkforceSpecDeps {
  projectIdOf(sessionId: string): Promise<number | null>;
  bucket: R2Bucket | undefined;
}

export async function readWorkforceRunSpec(deps: WorkforceSpecDeps, sessionId: string): Promise<WorkforceRunSpec | null> {
  if (!deps.bucket) return null;
  const projectId = await deps.projectIdOf(sessionId);
  if (projectId == null) return null;
  const entries = (await listWorkspaceFiles(deps.bucket, projectId))
    .filter((entry) => !SKIPPED_DIRS.test(entry.path) && !BINARY.test(entry.path) && entry.size <= WORKFORCE_SPEC_LIMITS.fileBytes)
    // The manifest first, so a cap on the file count can never drop it.
    .sort((a, b) => Number(MANIFEST_READ_PATHS.includes(b.path)) - Number(MANIFEST_READ_PATHS.includes(a.path)))
    .slice(0, WORKFORCE_SPEC_LIMITS.files);
  const files: Record<string, string> = {};
  let total = 0;
  for (const entry of entries) {
    if (total + entry.size > WORKFORCE_SPEC_LIMITS.totalBytes) continue;
    const text = await readWorkspaceFile(deps.bucket, projectId, entry.path);
    if (text === null) continue;
    files[entry.path] = text;
    total += entry.size;
  }
  return manifestFilesDeclareAgents(files) ? { projectId, files } : null;
}

/** The spec for a session, over the real database and bucket. */
export function loadWorkforceRunSpec(db: Db, env: Env, tenantId: number, sessionId: string): Promise<WorkforceRunSpec | null> {
  return readWorkforceRunSpec({ projectIdOf: () => appProjectIdOfSession(db, tenantId, sessionId), bucket: env.UPLOADS }, sessionId);
}
