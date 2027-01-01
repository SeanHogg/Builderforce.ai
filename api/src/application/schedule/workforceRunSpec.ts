/**
 * What the session container needs to run a session's workforce itself (WC-G019): the session's APP project and its
 * files (the manifest, and what the agents read), taken from the same workspace store the IDE and the board read —
 * the container is handed them in the run body, so it never loads the production board to find them.
 *
 * A session whose app does not declare agents has no workforce spec: its run stays the board-driven Play it always
 * was (`api/session-container/server.mjs`, the `sessionUrl` path).
 */
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { declaredAgentIdsOfManifest } from '@builderforce/agent-workforce/declared';
import { manifestAgentRef } from '@builderforce/agent-workforce/manifest-agent-ref';
import { declaresAgents } from '@builderforce/agent-workforce/org';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { appProjectIdOfSession } from '../workspace/sessionAppProject';
import { listWorkspaceFiles, readWorkspaceFile } from '../ide/workspaceStore';
import { readProjectManifest, workspaceManifestSource } from '../workspace/manifestSource';

/** The caps on what is sent: a run body is one JSON POST into a container, not a repository clone. */
export const WORKFORCE_SPEC_LIMITS = { files: 2_000, fileBytes: 1_000_000, totalBytes: 8_000_000 } as const;

/** Binary assets are not read as text (a text decode would corrupt them, and an agent reads source). */
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|otf|mp[34]|mov|wasm|bin)$/i;
const SKIPPED_DIRS = /(^|\/)(node_modules|\.git)\//;

export interface WorkforceRunSpec {
  projectId: number;
  /** Project-relative path → text. */
  files: Record<string, string>;
  /** The agents the manifest declares, in each spelling a canvas call may name them by: the only ones the run's page may act as. */
  agentRefs?: string[];
}

export interface WorkforceSpecDeps {
  projectIdOf(sessionId: string): Promise<number | null>;
  bucket: R2Bucket | undefined;
}

export async function readWorkforceRunSpec(deps: WorkforceSpecDeps, sessionId: string): Promise<WorkforceRunSpec | null> {
  if (!deps.bucket) return null;
  const projectId = await deps.projectIdOf(sessionId);
  if (projectId == null) return null;
  // No agents declared: the board-driven Play covers the run, so none of the project's files are read.
  const manifest = await readProjectManifest(workspaceManifestSource(deps.bucket, async () => projectId), projectId);
  if (!manifest || !declaresAgents(manifest)) return null;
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
  return { projectId, files, agentRefs: declaredAgentIdsOfManifest(manifest).flatMap((id) => [id, manifestAgentRef(id)]) };
}

/** The spec for a session, over the real database and bucket. */
export function loadWorkforceRunSpec(db: Db, env: Env, tenantId: number, sessionId: string): Promise<WorkforceRunSpec | null> {
  return readWorkforceRunSpec({ projectIdOf: () => appProjectIdOfSession(db, tenantId, sessionId), bucket: env.UPLOADS }, sessionId);
}
