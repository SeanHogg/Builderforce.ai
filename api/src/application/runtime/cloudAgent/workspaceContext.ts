/**
 * workspaceContext — what a cloud run is TOLD about its repo: the bound repo's identity, the
 * base-branch listing and the branch diff, resolved once and cached so a multi-step loop does not
 * re-read the same tree on every tick. Split out of `prd.ts`.
 */
import { STANDARDS_PATH } from '@builderforce/run-context';
import { reportCaughtError, reportedFallback } from '../../observability/caughtErrorReporter';
import { resolveTicketRepoContext } from '../../repos/commitFileAsPendingChange';
import { listBranchDiff, listRepoFiles, readRepoFile } from '../../repos/readRepoContents';
import { resolveIdeWorkspaceForRun, snapshotIdeWorkspace } from './ideWorkspaceCoding';
import { getOrSetCachedWhen } from '../../../infrastructure/cache/readThroughCache';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

/**
 * The repo the agent will actually run against, surfaced up-front so a WRONG or
 * EMPTY binding is visible BEFORE the model spends a single LLM call. Bundles:
 *   • the bound repo's identity (or why none is bound),
 *   • a compact top-level listing of the base branch + total file count — the
 *     "is this the right repo?" signal (exec #54 returned a conceptual non-answer
 *     because the agent was never shown the repo only contained `agent-runtime`),
 *   • what a PRIOR pass committed to this task's branch (so a re-run reconciles
 *     and cleans up dead files rather than blindly appending).
 *
 * Resolves the ticket repo ONCE (was a separate call per concern). The base-branch
 * tree is slow-changing and re-read on every re-run of the same task, so it is
 * served through the read-through cache keyed by repo+base. Best-effort: any miss
 * yields an empty workspace (never throws — context prep must not fail on this), marked
 * `listingUnavailable` when the read FAILED so it is never mistaken for an empty project.
 */
export interface WorkspaceContext {
  /** Bound repo identity, or null when no usable repo is bound. */
  repo: { owner: string; repo: string; provider: string; base: string } | null;
  /**
   * IDE R2 workspace when no git repo is bound (ticket 3089). A Brain-created
   * project still has a working tree — cloud writes land here instead of in a
   * finish-summary dump.
   */
  ide?: { projectId: number; projectName: string };
  /** Why no repo (when `repo` is null) — surfaced to the agent + the timeline. */
  reason?: string;
  /** Top-level entries (dirs as `name/`, root files as `name`) on the base branch. */
  topLevel: string[];
  /** Total blob count on the base branch (capped by the tree lister). */
  fileCount: number;
  truncated: boolean;
  /** The workspace could not be READ: `topLevel` / `fileCount` are unknown, not empty. */
  listingUnavailable?: true;
  /** Files a prior pass already committed to this task's branch. */
  priorChanges: Array<{ path: string; status: string }>;
  standardsOverride?: string;
}

/**
 * Compact repo snapshot appended to the PRD-draft prompt so a first draft is
 * grounded in the bound workspace, not title+description alone. Host-delivered
 * runs never reach `prepareCloudRun`, so this has to live with `ensureTaskPrd`.
 * Pure — no I/O — so the write-path test can pin the shape without mocking GitHub.
 */
export function workspaceBriefForPrd(ws: WorkspaceContext): string {
  const lines: string[] = [];
  if (ws.repo) {
    lines.push(`Bound repo: ${ws.repo.owner}/${ws.repo.repo} (${ws.repo.provider}, base ${ws.repo.base}).`);
  } else if (ws.ide) {
    lines.push(`IDE workspace: ${ws.ide.projectName} (project ${ws.ide.projectId}).`);
  } else if (ws.reason) {
    lines.push(`No coding target bound: ${ws.reason}`);
  }
  if (ws.topLevel.length > 0) {
    lines.push(`Top-level: ${ws.topLevel.join(', ')}${ws.truncated ? ' (truncated)' : ''}.`);
  }
  if (ws.fileCount > 0) {
    lines.push(`Tracked files: ${ws.fileCount}.`);
  }
  if (ws.priorChanges.length > 0) {
    const shown = ws.priorChanges.slice(0, 20).map((c) => `${c.status} ${c.path}`);
    const extra = ws.priorChanges.length > 20 ? '…' : '';
    lines.push(`Prior branch changes: ${shown.join(', ')}${extra}.`);
  }
  return lines.join('\n');
}

export async function loadWorkspaceContext(
  env: Env,
  db: Db,
  secret: string,
  tenantId: number,
  taskId: number,
): Promise<WorkspaceContext> {
  const empty: WorkspaceContext = { repo: null, topLevel: [], fileCount: 0, truncated: false, priorChanges: [] };
  // Kept outside the `try` so a failed snapshot still names the workspace the run writes to.
  let ide: WorkspaceContext['ide'];
  try {
    const resolved = await resolveTicketRepoContext(db, secret, tenantId, taskId);
    if (!resolved.ok) {
      // Ticket 3089: Brain/zero-setup tenants have no git. The IDE workspace is
      // the working tree — do not tell the model there are no files to edit.
      const ideRun = await resolveIdeWorkspaceForRun(env, db, tenantId, taskId);
      if (ideRun) {
        ide = { projectId: ideRun.projectId, projectName: ideRun.projectName };
        const snap = await snapshotIdeWorkspace(ideRun);
        return { repo: null, ...snap, priorChanges: [] };
      }
      return { ...empty, reason: resolved.reason };
    }
    const { ctx } = resolved;
    const readCtx = { provider: ctx.provider, host: ctx.host, owner: ctx.owner, repo: ctx.repo, token: ctx.token, ref: ctx.base };

    const [listing, diff, standards] = await Promise.all([
      getOrSetCachedWhen(
        env,
        `repo-tree:${ctx.repoId}:${ctx.base}`,
        () => listRepoFiles(readCtx),
        (tree) => tree.ok,
        { kvTtlSeconds: 120, l1TtlMs: 30_000 },
      ),
      listBranchDiff({ ...readCtx, ref: ctx.branch }, ctx.base, ctx.branch),
      readRepoFile(readCtx, STANDARDS_PATH).catch(reportedFallback(undefined, {
        source: 'application/runtime/cloudAgent/workspaceContext.ts',
        operation: 'readEngineeringStandards',
      })),
    ]);

    let topLevel: string[] = [];
    let fileCount = 0;
    let truncated = false;
    if (listing.ok) {
      fileCount = listing.paths.length;
      truncated = listing.truncated;
      topLevel = [...new Set(listing.paths.map((p) => {
        const i = p.indexOf('/');
        return i === -1 ? p : `${p.slice(0, i)}/`;
      }))].sort().slice(0, 40);
    } else {
      reportCaughtError(new Error(listing.reason), { source: 'application/runtime/cloudAgent/workspaceContext.ts', operation: 'listRepoFiles', context: { tenantId, taskId, repoId: ctx.repoId } });
    }

    return {
      repo: { owner: ctx.owner, repo: ctx.repo, provider: ctx.provider, base: ctx.base },
      ...(standards?.ok ? { standardsOverride: standards.content } : {}),
      topLevel,
      fileCount,
      truncated,
      ...(listing.ok ? {} : { listingUnavailable: true as const }),
      priorChanges: diff.ok ? diff.files : [],
    };
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/cloudAgent/workspaceContext.ts", operation: "loadWorkspaceContext", context: { logMessage: '[cloud-context] workspace snapshot load failed', details: { tenantId, taskId, ideProjectId: ide?.projectId, error } } });
    return { ...empty, ...(ide ? { ide } : {}), listingUnavailable: true };
  }
}
