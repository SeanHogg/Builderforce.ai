/**
 * THE port for reading a session app's manifest (`builderforce.json` and its sibling paths) from the workspace store, and
 * the ONE cached, parsed session manifest every API reader shares.
 *
 * Consumers, all through here: the session container's run spec and the canvas agent tools' org
 * (`sessionContainerWorkforceSpec`), the schedule settings' declared grants (`declaredGrants`) and the due-agent
 * resolution of a scheduled wake. It wraps the R2 reader the IDE and the board already use (`ide/workspaceStore`); nothing
 * else lists `MANIFEST_READ_PATHS` against the bucket, and the parse is agent-workforce's `parseManifestSource`.
 *
 * The adapter takes the project resolver as `projectIdOf`, so the port itself stays free of any particular table;
 * `sessionManifestSourceFor` is the one wiring of it to the real bucket and the database.
 */
import { MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import { parseManifestSource } from '@builderforce/agent-workforce/declared';
import type { WorkforceManifest } from '@builderforce/agent-workforce/org';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { readWorkspaceFile, workspaceKey } from '../ide/workspaceStore';
import { appProjectIdOfSession } from './sessionAppProject';

/** Where a session's manifest is and which version of it this is (R2's etag: a saved manifest is a new version). */
export interface ManifestHead {
  projectId: number;
  path: string;
  version: string;
}

/** The session app's manifest file, or null when the session has no app or its app has no manifest. */
export interface ManifestSource {
  head(tenantId: number, sessionId: string): Promise<ManifestHead | null>;
  read(projectId: number, path: string): Promise<string | null>;
}

/** The session's parsed manifest and the project it was read from. */
export interface SessionManifest {
  projectId: number;
  manifest: WorkforceManifest;
}

/** The workspace-backed adapter. A missing bucket reads as "no manifest". */
export function workspaceManifestSource(
  bucket: R2Bucket | undefined,
  projectIdOf: (tenantId: number, sessionId: string) => Promise<number | null>,
): ManifestSource {
  return {
    async head(tenantId, sessionId) {
      if (!bucket) return null;
      const projectId = await projectIdOf(tenantId, sessionId);
      if (projectId == null) return null;
      for (const path of MANIFEST_READ_PATHS) {
        const object = await bucket.head(workspaceKey(projectId, path));
        if (object) return { projectId, path, version: object.etag };
      }
      return null;
    },
    async read(projectId, path) {
      return bucket ? readWorkspaceFile(bucket, projectId, path) : null;
    },
  };
}

/**
 * THE one factory for the real manifest source of a request: the environment's bucket, the session's app project resolved
 * from the database. The schedule routes, the canvas agent tool use case and the container run host all call this.
 */
export const sessionManifestSourceFor = (db: Db, env: Env): ManifestSource =>
  workspaceManifestSource(env.UPLOADS, (tenantId, sessionId) => appProjectIdOfSession(db, tenantId, sessionId));

/**
 * A project's manifest: the FIRST of `MANIFEST_READ_PATHS` the project holds, parsed. Null when there is none or it is not
 * JSON (a manifest that cannot be read declares nothing; the run's own start reports why).
 */
export async function readProjectManifest(source: ManifestSource, projectId: number): Promise<WorkforceManifest | null> {
  for (const path of MANIFEST_READ_PATHS) {
    const text = await source.read(projectId, path);
    if (text !== null) return parseManifestSource(text) ?? null;
  }
  return null;
}

/**
 * The session's parsed manifest, CACHED by the manifest file's version (R2's etag): a saved manifest is a new key, so there
 * is nothing to invalidate and a stale answer cannot be served. The one reading `declaredGrants` and the session workforce
 * org both use.
 */
export async function cachedSessionManifest(env: Env, source: ManifestSource, tenantId: number, sessionId: string): Promise<SessionManifest | null> {
  const head = await source.head(tenantId, sessionId);
  if (!head) return null;
  const manifest = await getOrSetCached<WorkforceManifest | null>(
    env,
    `session-manifest:${head.projectId}:${head.path}:${head.version}`,
    async () => {
      const text = await source.read(head.projectId, head.path);
      return text === null ? null : parseManifestSource(text) ?? null;
    },
    { kvTtlSeconds: 3600 },
  );
  return manifest ? { projectId: head.projectId, manifest } : null;
}
