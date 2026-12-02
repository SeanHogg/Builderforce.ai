import { ApiRequestError, isWorkerForFiles } from './apiClient';
import { IDE, projectsRequest } from './api';

// ---------------------------------------------------------------------------
// IDE ↔ repo bridge — import a repo into the R2 workspace, commit edits back,
// create a clean repo, and read sync status. Siblings of /files under the IDE base.
// ---------------------------------------------------------------------------

/** Project-scoped IDE base (mirrors filesBase, minus the /files segment). */
function ideProjectBase(projectId: number | string): string {
  return isWorkerForFiles() ? `/api/projects/${projectId}` : `${IDE}/projects/${projectId}`;
}

export interface RepoSyncStatus {
  linked: boolean;
  repoId?: string;
  owner?: string;
  repo?: string;
  provider?: string;
  lastSyncedRef?: string | null;
  lastSyncedAt?: string | null;
}

export interface RepoCommitResult {
  ok: true;
  branch: string;
  committed: number;
  deleted: number;
  prNumber: number | null;
  prUrl: string | null;
}

/** The push was refused: the branch changed on the remote since the last sync. */
export interface RepoCommitRemoteChanged {
  ok: false;
  remoteChanged: true;
}

export const ideRepoApi = {
  status: (projectId: number | string): Promise<RepoSyncStatus> =>
    projectsRequest<RepoSyncStatus>(`${ideProjectBase(projectId)}/repo-status`),

  import: (projectId: number | string, repoId: string, ref?: string): Promise<{ ok: boolean; imported: number; ref: string; truncated: boolean }> =>
    projectsRequest(`${ideProjectBase(projectId)}/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repoId, ref }),
    }),

  /**
   * Push the workspace to the repo. A 409 — the target branch moved on the remote since
   * the last import/push — resolves to `{ ok: false, remoteChanged: true }` instead of
   * throwing, so the caller can offer "push anyway" (re-send with `force: true`).
   */
  commit: async (
    projectId: number | string,
    repoId: string,
    opts: { message?: string; branch?: string; force?: boolean } = {},
  ): Promise<RepoCommitResult | RepoCommitRemoteChanged> => {
    try {
      return await projectsRequest<RepoCommitResult>(`${ideProjectBase(projectId)}/commit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoId, ...opts }),
        expectedErrors: [409],
      });
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) return { ok: false, remoteChanged: true };
      throw error;
    }
  },

  createRepo: (projectId: number | string, body: { name: string; provider?: string; private?: boolean; credentialId: string }): Promise<{ ok: boolean; repoId: string; owner: string; repo: string; committed: number }> =>
    projectsRequest(`${ideProjectBase(projectId)}/create-repo`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),

  /** Write the GitHub Actions deploy workflow into the repo (idempotent). */
  enableDeploys: (
    projectId: number | string,
    body: { repoId?: string; subdomain?: string; distDir?: string } = {},
  ): Promise<{ path: string; branch: string; workflow: string }> =>
    projectsRequest(`${ideProjectBase(projectId)}/enable-deploys`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
};
