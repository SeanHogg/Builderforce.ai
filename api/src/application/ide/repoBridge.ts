import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * repoBridge — connects the Designer's R2 workspace to a real git repo.
 *
 * R2 stays the authoritative working store for EVERY project (repo-linked or not).
 * A repo link is optional sync on top, built entirely on the existing cloud-native
 * (server-side, GitHub/GitLab/Bitbucket REST) helpers — no on-prem agent host:
 *
 *   • importRepoToWorkspace — clone a repo's files into R2 so an existing repo-mapped
 *     project opens in the Designer like VS Code.
 *   • commitWorkspaceToRepo — push R2 edits back as a branch + PR (or straight to the
 *     default branch for the initial push of a freshly-created repo).
 *   • createRemoteRepo — create a clean remote repo for a project that has none, bind
 *     it, and push the current workspace as the initial commit.
 *
 * Reuses: resolveRepoCredential (repo coords + decrypted token), createRepoSource
 * (tree/content reads), commitFileToRepo/deleteFileFromRepo + createPullRequest
 * (writes). Tenant scoping is the caller's responsibility (routes check
 * projectInTenant); repo/credential lookups here are additionally tenant-scoped.
 */
import { and, eq } from 'drizzle-orm';
import { buildDatabase } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { IDE_PREFIX } from '../project/projectTemplate';
import { resolveRepoCredential, isResolveError } from '../repos/resolveRepoCredential';
import { createRepoSource, makeRepoFetch, isExcludedPath, isBinaryPath, isSecretPath, readSourceFile } from '../repos/sources/RepoSource';
import { commitFileToRepo, deleteFileFromRepo, resolveRepoRefSha } from '../repos/commitFileToRepo';
import { createPullRequest } from '../repos/createPullRequest';
import { decryptCredentials } from '../integrations/credentialCrypto';
import {
  projectRepositories,
  integrationCredentials,
  pullRequests,
  repoBranches,
} from '../../infrastructure/database/schema';
import { resolveRepoApiTarget } from '../repos/repoApiTarget';
import { gitlabHeaders } from '../repos/sources/GitLabRepoSource';
import { renderDeployWorkflow, DEPLOY_WORKFLOW_PATH } from './deployWorkflow';
import { readJsonResponse } from '../shared/readJsonResponse';
import { pathsGoneFromWorkspace, readRepoBaseline, recordImportBaseline, writeRepoBaseline } from './workspaceRepoBaseline';

/** R2 key prefix for a project's Designer workspace. */
function workspacePrefix(projectId: number): string {
  return `${IDE_PREFIX}projects/${projectId}/`;
}

/** Cap how many files we pull from a repo into the workspace (token/subrequest budget). */
const MAX_IMPORT_FILES = 800;
/** Cap how many files a single commit touches (provider call budget). */
const MAX_COMMIT_FILES = 600;

const designerBranch = (projectId: number) => `builderforce/designer-${projectId}`;

export type RepoBridgeResult<T> = { ok: true } & T | { ok: false; status: number; error: string };

/** List every workspace file path + content from R2. */
async function listWorkspace(env: Env, projectId: number): Promise<Array<{ path: string; content: string }>> {
  const bucket = env.UPLOADS;
  if (!bucket) return [];
  const prefix = workspacePrefix(projectId);
  const out: Array<{ path: string; content: string }> = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const obj of page.objects ?? []) {
      const path = obj.key!.replace(prefix, '');
      if (!path) continue;
      const body = await bucket.get(obj.key!);
      out.push({ path, content: body ? await body.text() : '' });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/**
 * Import a repo's files into the project's R2 workspace so it opens in the Designer.
 * Skips vendored/binary/secret paths. Stamps the import baseline on the repo row.
 */
export async function importRepoToWorkspace(
  env: Env,
  tenantId: number,
  projectId: number,
  repoId: string,
  ref?: string,
): Promise<RepoBridgeResult<{ imported: number; ref: string; truncated: boolean }>> {
  const db = buildDatabase(env);
  const resolved = await resolveRepoCredential(db, integrationCredentialSecret(env), tenantId, repoId);
  if (isResolveError(resolved)) return { ok: false, status: resolved.status, error: resolved.error };
  const { repo, token } = resolved;
  if (repo.projectId !== projectId) return { ok: false, status: 400, error: 'Repository is not bound to this project' };

  const src = createRepoSource(repo.provider, { owner: repo.owner, repo: repo.repo, host: repo.host, token }, makeRepoFetch());
  const targetRef = ref?.trim() || repo.defaultBranch || (await src.getDefaultBranch().catch(() => 'main'));

  const tree = await src.getTree(targetRef).catch(() => null);
  if (!tree) return { ok: false, status: 502, error: 'Failed to read repository tree' };

  const files = tree.entries
    .filter((e) => e.type === 'file' && !isExcludedPath(e.path) && !isBinaryPath(e.path) && !isSecretPath(e.path))
    .slice(0, MAX_IMPORT_FILES);

  const bucket = env.UPLOADS;
  if (!bucket) return { ok: false, status: 503, error: 'Storage not configured' };
  const prefix = workspacePrefix(projectId);
  const importedPaths: string[] = [];
  let partial = 0;
  try {
    for (const f of files) {
      const read = await readSourceFile(src, f.path, targetRef).catch(() => null);
      if (read == null) continue; // oversize/binary/unreadable — skip, don't fail the whole import
      // A partly-read file must never enter the workspace: the next push would commit the
      // fragment over the real file. Skip it (the import reports itself truncated).
      if (read.truncated) {
        console.warn(`[repoBridge] ${f.path} was read only in part (${read.truncatedReason ?? 'incomplete'}); not imported`);
        partial += 1;
        continue;
      }
      await bucket.put(`${prefix}${f.path}`, read.content);
      importedPaths.push(f.path);
    }
  } finally {
    // The baseline: only what was imported (so far, if a write failed) — a skipped, capped or
    // unreadable file is not in it, so the next push never deletes it. Best-effort.
    await recordImportBaseline(bucket, projectId, repoId, importedPaths);
  }
  const imported = importedPaths.length;

  // The head this import read — the merge guard's "remote unchanged since" mark for the next push.
  const headSha = await resolveRepoRefSha({ provider: repo.provider, host: repo.host, owner: repo.owner, repo: repo.repo, token }, targetRef);
  await db
    .update(projectRepositories)
    .set({ lastSyncedRef: targetRef, lastSyncedSha: headSha, lastSyncedAt: new Date() })
    .where(and(eq(projectRepositories.id, repoId), eq(projectRepositories.tenantId, tenantId)));

  return { ok: true, imported, ref: targetRef, truncated: tree.truncated || files.length >= MAX_IMPORT_FILES || partial > 0 };
}

/**
 * Delete the baseline paths gone from the workspace that the base tree still holds —
 * never a vendored, binary or secret path, at most MAX_COMMIT_FILES. `pending`: what is
 * still to delete next push (a failed delete, past the cap, or the base tree unreadable);
 * a path no longer on base, or one never to be deleted, is not pending.
 */
async function deleteGoneFiles(
  src: { getTree(ref: string): Promise<{ entries: Array<{ path: string; type: string }> }> },
  base: string,
  gone: readonly string[],
  deleteFile: (path: string) => Promise<{ ok: boolean }>,
): Promise<{ deleted: number; pending: string[] }> {
  const deletable = gone.filter((path) => !isExcludedPath(path) && !isBinaryPath(path) && !isSecretPath(path));
  if (deletable.length === 0) return { deleted: 0, pending: [] };
  let onBase: Set<string>;
  try {
    onBase = new Set((await src.getTree(base)).entries.filter((e) => e.type === 'file').map((e) => e.path));
  } catch (error) {
    reportCaughtError(error, { source: 'application/ide/repoBridge.ts', operation: 'deleteGoneFiles', level: 'warning', context: { base } });
    return { deleted: 0, pending: deletable };
  }
  const toDelete = deletable.filter((path) => onBase.has(path));
  const pending = toDelete.slice(MAX_COMMIT_FILES);
  let deleted = 0;
  for (const path of toDelete.slice(0, MAX_COMMIT_FILES)) {
    if ((await deleteFile(path)).ok) deleted += 1;
    else pending.push(path);
  }
  return { deleted, pending };
}

/**
 * Push the R2 workspace back to the repo. Adds/updates every workspace file and
 * deletes repo files no longer present, onto `branch` (default the project's
 * designer branch), then opens/refreshes a PR — UNLESS `branch === base`, in which
 * case it commits straight to the default branch (used for a new repo's first push).
 */
export async function commitWorkspaceToRepo(
  env: Env,
  tenantId: number,
  projectId: number,
  repoId: string,
  opts: { message?: string; branch?: string; force?: boolean },
): Promise<RepoBridgeResult<{ branch: string; committed: number; deleted: number; prNumber: number | null; prUrl: string | null }>> {
  const db = buildDatabase(env);
  const resolved = await resolveRepoCredential(db, integrationCredentialSecret(env), tenantId, repoId);
  if (isResolveError(resolved)) return { ok: false, status: resolved.status, error: resolved.error };
  const { repo, token } = resolved;
  if (repo.projectId !== projectId) return { ok: false, status: 400, error: 'Repository is not bound to this project' };

  const src = createRepoSource(repo.provider, { owner: repo.owner, repo: repo.repo, host: repo.host, token }, makeRepoFetch());
  const base = repo.defaultBranch || (await src.getDefaultBranch().catch(() => 'main'));
  const branch = opts.branch?.trim() || designerBranch(projectId);
  const message = opts.message?.trim() || `Designer: update from IDE workspace`;
  const directToBase = branch === base;
  const writeRef = directToBase ? base : branch;
  const coords = { provider: repo.provider, host: repo.host, owner: repo.owner, repo: repo.repo, token };

  // Merge guard: the ref moved on the remote since our last import/push — refuse rather
  // than overwrite someone else's work, unless the caller forces it. An unknown head never blocks.
  if (!opts.force && repo.lastSyncedSha && repo.lastSyncedRef === writeRef) {
    const head = await resolveRepoRefSha(coords, writeRef);
    if (head && head !== repo.lastSyncedSha) {
      return { ok: false, status: 409, error: `'${writeRef}' changed on the remote since the last sync — import it first, or push with force` };
    }
  }

  const workspace = await listWorkspace(env, projectId);
  if (workspace.length === 0) return { ok: false, status: 400, error: 'Workspace is empty — nothing to commit' };
  const workspacePaths = new Set(workspace.map((f) => f.path));

  // Adds / updates.
  let committed = 0;
  let lastSha: string | null = null;
  for (const f of workspace.slice(0, MAX_COMMIT_FILES)) {
    const res = await commitFileToRepo({ ...coords, branch, base, path: f.path, content: f.content, message });
    if (res.ok) { committed += 1; lastSha = res.commitSha ?? lastSha; }
  }

  // Deletions: ONLY what this repo's baseline held and the workspace has since lost (and
  // the base tree still has). A file never imported — read in part, past an import cap,
  // unreadable — is not in the baseline, so it is never deleted. A missing baseline (a
  // workspace from before baselines) deletes nothing; an UNREADABLE one deletes nothing
  // and is not rewritten, so the deletes it holds wait for it to read again.
  const bucket = env.UPLOADS;
  const baseline = bucket ? await readRepoBaseline(bucket, projectId, repoId) : { state: 'missing' as const };
  if (baseline.state !== 'ok') {
    console.warn(`[repoBridge] repo ${repoId} of project ${projectId}: baseline ${baseline.state === 'unreadable' ? `unreadable (${baseline.reason})` : 'missing'}; this push deletes nothing`);
  }
  const deletion = await deleteGoneFiles(src, base, pathsGoneFromWorkspace(baseline, workspacePaths), (path) => deleteFileFromRepo({
    ...coords, branch, path, message: `Designer: remove ${path}`,
  }));
  const deleted = deletion.deleted;
  // What the repo now holds of ours: the workspace, plus every delete still pending (retried next push).
  if (bucket && baseline.state !== 'unreadable') await writeRepoBaseline(bucket, projectId, repoId, [...workspacePaths, ...deletion.pending]);

  // Open a PR for a feature branch; an initial push straight to default has no PR.
  let prNumber: number | null = null;
  let prUrl: string | null = null;
  if (!directToBase && committed + deleted > 0) {
    const pr = await createPullRequest({
      ...coords,
      head: branch, base, title: `Designer changes — project ${projectId}`,
      body: `Changes pushed from the BuilderForce Designer (IDE) workspace.\n\n${committed} file(s) updated, ${deleted} removed.`,
    });
    if (pr.ok) {
      prNumber = pr.number;
      prUrl = pr.url;
      // Record the branch + PR so the PR panel links to it (best-effort, never blocks).
      const now = new Date();
      await db.insert(repoBranches).values({
        tenantId, segmentId: repo.segmentId ?? null, repoId: repo.id, taskId: null,
        name: branch, baseBranch: base, createdBy: 'designer', createdAt: now,
      }).catch((error) => { /* best-effort */ 
        reportCaughtError(error, { source: "application/ide/repoBridge.ts", operation: "commitWorkspaceToRepo" });
      });
      await db.insert(pullRequests).values({
        tenantId, segmentId: repo.segmentId ?? null, projectId, repoId: repo.id, taskId: null,
        provider: repo.provider, branchName: branch, baseBranch: base, status: 'open',
        number: prNumber, url: prUrl, createdAt: now, updatedAt: now,
      }).catch((error) => { /* best-effort */ 
        reportCaughtError(error, { source: "application/ide/repoBridge.ts", operation: "commitWorkspaceToRepo" });
      });
    }
  }

  await db
    .update(projectRepositories)
    .set({ lastSyncedRef: writeRef, lastSyncedSha: (await resolveRepoRefSha(coords, writeRef)) ?? lastSha, lastSyncedAt: new Date() })
    .where(and(eq(projectRepositories.id, repoId), eq(projectRepositories.tenantId, tenantId)));

  return { ok: true, branch, committed, deleted, prNumber, prUrl };
}

/** The cloud host for a provider, used when a create call reported none. */
function defaultProviderHost(provider: string): string {
  return provider === 'bitbucket' ? 'bitbucket.org' : provider === 'gitlab' ? 'gitlab.com' : 'github.com';
}

/** Decrypt the git token for a tenant integration credential by id. */
async function tokenForCredential(env: Env, tenantId: number, credentialId: string): Promise<string | null> {
  const db = buildDatabase(env);
  const [cred] = await db
    .select()
    .from(integrationCredentials)
    .where(and(
      eq(integrationCredentials.id, credentialId),
      eq(integrationCredentials.tenantId, tenantId),
      eq(integrationCredentials.isEnabled, true),
    ));
  if (!cred) return null;
  const creds = await decryptCredentials(cred.credentialsEnc, cred.iv, integrationCredentialSecret(env), tenantId);
  return (creds?.accessToken as string | undefined) ?? (creds?.apiToken as string | undefined) ?? (creds?.token as string | undefined) ?? null;
}

interface CreatedRemoteRepo { owner: string; repo: string; defaultBranch: string; cloneUrl: string | null; host: string | null }

type CreateRepoResult = { ok: true; repo: CreatedRemoteRepo } | { ok: false; error: string };

/** A provider's repo-create call; `host` null means the provider's cloud host. */
type CreateRepoFn = (host: string | null, token: string, name: string, isPrivate: boolean) => Promise<CreateRepoResult>;

/**
 * Create a clean remote repo via the provider API. Every edition gets a repo with a
 * default branch already on it, because the initial workspace push commits ONTO that
 * branch — a repo with no branch has nothing to commit against.
 *
 * GitHub gets it from `auto_init`. Bitbucket (both editions) creates the repo EMPTY
 * with no equivalent flag, which is fine here for a different reason: the first
 * commit on each edition can create its own starting branch — Cloud's `/src` POST
 * and Server's `PUT /browse` with `sourceBranch` both do — so the reported default
 * branch is what that first commit lands on.
 *
 * GitLab gets it from `initialize_with_readme`, which commits a README onto the
 * instance's default branch.
 *
 * Providers are dispatched through `REPO_CREATORS`; adding one is a new entry there,
 * not another branch here. Any provider without an entry is refused.
 */
export async function createProviderRepo(
  provider: string,
  host: string | null,
  token: string,
  name: string,
  isPrivate: boolean,
): Promise<CreateRepoResult> {
  // Own-property check: a bare index would resolve 'constructor' etc. off Object.prototype.
  const create = Object.prototype.hasOwnProperty.call(REPO_CREATORS, provider) ? REPO_CREATORS[provider] : undefined;
  if (!create) return { ok: false, error: `Creating a repo is not yet implemented for provider '${provider}'` };
  return create(host, token, name, isPrivate);
}

/** GitHub repo creation under the authenticated user; `auto_init` seeds the default branch. */
async function createGithubRepo(
  host: string | null,
  token: string,
  name: string,
  isPrivate: boolean,
): Promise<CreateRepoResult> {
  const apiBase = resolveRepoApiTarget({ provider: 'github', host, owner: '', repo: '' }).apiBase;
  const res = await fetch(`${apiBase}/user/repos`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'BuilderForce-IDE/1.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name, private: isPrivate, auto_init: true }),
  }).catch(() => null);
  if (!res) return { ok: false, error: 'Repo-create request failed (network)' };
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    return { ok: false, error: `GitHub ${res.status}: ${t.slice(0, 200)}` };
  }
  const body = (await readJsonResponse(res)) as
    | { name?: string; owner?: { login?: string }; default_branch?: string; clone_url?: string } | null;
  if (!body?.owner?.login || !body.name) return { ok: false, error: 'GitHub returned an unexpected repo payload' };
  return {
    ok: true,
    repo: { owner: body.owner.login, repo: body.name, defaultBranch: body.default_branch ?? 'main', cloneUrl: body.clone_url ?? null, host },
  };
}

/**
 * Bitbucket repo creation, both editions.
 *
 * The two disagree on everything except the intent: Cloud names the repo in the URL
 * (`POST /repositories/{workspace}/{slug}`) and takes `is_private`; Server posts to
 * the PROJECT (`POST /rest/api/1.0/projects/{key}/repos`) and takes `scmId` +
 * `public` (the inverse of private). Cloud answers with `full_name` and an https
 * clone link in `links.clone[]`; Server answers with `slug`/`project.key` and its
 * clone links in `links.clone[]` too, but tagged `http` rather than `https`.
 *
 * `owner` here is the WORKSPACE on Cloud and the PROJECT KEY on Server — the same
 * ambiguity `bitbucketServerRepoPath` documents — so the caller's chosen owner is
 * echoed back rather than re-derived.
 */
async function createBitbucketRepo(
  host: string | null,
  token: string,
  name: string,
  isPrivate: boolean,
): Promise<CreateRepoResult> {
  const owner = bitbucketOwnerFromName(name);
  if (!owner) {
    return {
      ok: false,
      error: 'Bitbucket needs a workspace (Cloud) or project key (Server) — name the repository as "<workspace>/<repo>"',
    };
  }
  let api: ReturnType<typeof resolveRepoApiTarget>;
  try {
    api = resolveRepoApiTarget({ provider: 'bitbucket', host, owner: owner.owner, repo: owner.repo });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'unsupported Bitbucket host' };
  }
  const isServer = api.flavor === 'bitbucket-server';
  const url = isServer ? `${api.apiBase}/projects/${encodeURIComponent(owner.owner)}/repos` : api.repoBase;
  const body = isServer
    ? { name: owner.repo, scmId: 'git', public: !isPrivate }
    : { scm: 'git', is_private: isPrivate };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'BuilderForce-IDE/1.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { ok: false, error: 'Repo-create request failed (network)' };
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    return { ok: false, error: `Bitbucket ${res.status}: ${t.slice(0, 200)}` };
  }
  const created = (await readJsonResponse(res)) as {
    slug?: string; name?: string;
    mainbranch?: { name?: string } | null;
    links?: { clone?: Array<{ name?: string; href?: string }> };
  } | null;
  if (!created) return { ok: false, error: 'Bitbucket returned an unexpected repo payload' };
  const clone = (created.links?.clone ?? []).find((c) => c.name === 'https' || c.name === 'http')?.href ?? null;
  return {
    ok: true,
    repo: {
      owner: owner.owner,
      repo: created.slug ?? created.name ?? owner.repo,
      // A freshly created Bitbucket repo has NO branches on either edition, so there
      // is no default branch to read — 'main' is what the initial commit will create.
      defaultBranch: created.mainbranch?.name ?? 'main',
      cloneUrl: clone,
      host,
    },
  };
}

/** Split a Bitbucket repo name into `<workspace-or-project-key>/<repo>`. Bitbucket
 *  has no "create under the authenticated user" endpoint the way GitHub does, so the
 *  owner cannot be inferred and must be given. */
function bitbucketOwnerFromName(name: string): { owner: string; repo: string } | null {
  const slash = name.indexOf('/');
  if (slash <= 0 || slash === name.length - 1) return null;
  return { owner: name.slice(0, slash), repo: name.slice(slash + 1) };
}

/**
 * GitLab repo (project) creation, under the token owner's personal namespace.
 *
 * Auth goes through the shared `gitlabHeaders` (Bearer + PRIVATE-TOKEN). `owner` is the namespace's FULL path (groups nest), so
 * it is read from `namespace.full_path`, falling back to `path_with_namespace`
 * minus the project segment.
 */
async function createGitlabRepo(
  host: string | null,
  token: string,
  name: string,
  isPrivate: boolean,
): Promise<CreateRepoResult> {
  const apiBase = resolveRepoApiTarget({ provider: 'gitlab', host, owner: '', repo: '' }).apiBase;
  let res: Response;
  try {
    res = await fetch(`${apiBase}/projects`, {
      method: 'POST',
      headers: gitlabHeaders(token, { 'User-Agent': 'BuilderForce-IDE/1.0', 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name, visibility: isPrivate ? 'private' : 'public', initialize_with_readme: true }),
    });
  } catch (error) {
    return { ok: false, error: `Repo-create request failed (network): ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!res.ok) {
    return { ok: false, error: `GitLab: ${res.status} ${await gitlabErrorMessage(res)}` };
  }
  let created: {
    path?: string;
    path_with_namespace?: string;
    namespace?: { full_path?: string } | null;
    default_branch?: string | null;
    http_url_to_repo?: string;
  } | null;
  try {
    created = await res.json();
  } catch (error) {
    return { ok: false, error: `GitLab returned an unreadable repo payload: ${error instanceof Error ? error.message : String(error)}` };
  }
  const owner = created?.namespace?.full_path
    ?? created?.path_with_namespace?.split('/').slice(0, -1).join('/');
  if (!created?.path || !owner) return { ok: false, error: 'GitLab returned an unexpected repo payload' };
  return {
    ok: true,
    repo: {
      owner,
      repo: created.path,
      defaultBranch: created.default_branch ?? 'main',
      cloneUrl: created.http_url_to_repo ?? null,
      host: host ?? defaultProviderHost('gitlab'),
    },
  };
}

/** GitLab's error text: `message` (a string, or a field → errors map on 400) or `error`. */
async function gitlabErrorMessage(res: Response): Promise<string> {
  let text: string;
  try {
    text = await res.text();
  } catch (error) {
    return `(unreadable error body: ${error instanceof Error ? error.message : String(error)})`;
  }
  let parsed: { message?: unknown; error?: unknown } | null;
  try {
    parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
  } catch {
    // error-logging: not JSON (proxy/HTML error page) — the raw text below is the message.
    parsed = null;
  }
  const detail = parsed?.message ?? parsed?.error;
  const message = typeof detail === 'string' ? detail : detail != null ? JSON.stringify(detail) : text;
  return message.slice(0, 200);
}

/** Repo-create implementations by provider id; see `createProviderRepo`. */
const REPO_CREATORS: Record<string, CreateRepoFn> = {
  github: createGithubRepo,
  bitbucket: createBitbucketRepo,
  gitlab: createGitlabRepo,
};

/**
 * Create a clean remote repo for a project that has none, bind it (default if
 * first), and push the current R2 workspace as the initial commit on its default
 * branch. The "go live with a real codebase" on-ramp.
 */
export async function createRemoteRepo(
  env: Env,
  tenantId: number,
  projectId: number,
  input: { provider?: string; host?: string | null; name: string; private?: boolean; credentialId: string },
): Promise<RepoBridgeResult<{ repoId: string; owner: string; repo: string; committed: number }>> {
  const provider = input.provider?.trim() || 'github';
  const name = input.name.trim();
  if (!name) return { ok: false, status: 400, error: 'Repository name is required' };

  const token = await tokenForCredential(env, tenantId, input.credentialId);
  if (!token) return { ok: false, status: 400, error: 'Credential not found or has no usable token' };

  // The host decides the Bitbucket EDITION (and the GitHub Enterprise base), so it
  // must reach the create call — defaulting it away silently aimed every Bitbucket
  // create at Cloud.
  const created = await createProviderRepo(provider, input.host ?? null, token, name, input.private ?? true);
  if (!created.ok) return { ok: false, status: 502, error: created.error };

  const db = buildDatabase(env);
  const existing = await db
    .select({ id: projectRepositories.id })
    .from(projectRepositories)
    .where(and(eq(projectRepositories.projectId, projectId), eq(projectRepositories.tenantId, tenantId)));

  const [row] = await db
    .insert(projectRepositories)
    .values({
      tenantId,
      projectId,
      provider,
      // Fall back to the PROVIDER'''s cloud host, not GitHub'''s — a Bitbucket repo
      // recorded against 'github.com' would resolve to the wrong dialect forever after.
      host: created.repo.host ?? defaultProviderHost(provider),
      owner: created.repo.owner,
      repo: created.repo.repo,
      defaultBranch: created.repo.defaultBranch,
      cloneUrlHttps: created.repo.cloneUrl,
      isDefault: existing.length === 0,
      credentialId: input.credentialId,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return { ok: false, status: 409, error: 'A repository with this owner/name is already bound to the project' };

  // Initial push: commit straight to the default branch (branch === base ⇒ no PR).
  const push = await commitWorkspaceToRepo(env, tenantId, projectId, row.id, {
    branch: created.repo.defaultBranch,
    message: 'Initial commit from BuilderForce Designer',
  });
  const committed = push.ok ? push.committed : 0;

  return { ok: true, repoId: row.id, owner: created.repo.owner, repo: created.repo.repo, committed };
}

/** Linked-repo status for the IDE — the default repo + import baseline, or unlinked. */
/**
 * Write the Builderforce deploy workflow into the repo, turning on the
 * GitHub-driven build → deploy pipeline.
 *
 * Committed to the DEFAULT BRANCH on purpose: a workflow only runs from the
 * branch it lives on, so putting it on the designer branch would mean it never
 * fires until that PR merged — i.e. "enable deploys" would silently do nothing.
 *
 * Idempotent: re-running overwrites the file, which is how a subdomain or branch
 * change is applied.
 */
export async function enableGitHubDeploys(
  env: Env,
  tenantId: number,
  projectId: number,
  repoId: string,
  opts: { apiOrigin: string; subdomain?: string | null; distDir?: string },
): Promise<RepoBridgeResult<{ path: string; branch: string; workflow: string }>> {
  const db = buildDatabase(env);
  const resolved = await resolveRepoCredential(db, integrationCredentialSecret(env), tenantId, repoId);
  if (isResolveError(resolved)) return { ok: false, status: resolved.status, error: resolved.error };
  const { repo, token } = resolved;
  if (repo.projectId !== projectId) return { ok: false, status: 400, error: 'Repository is not bound to this project' };
  if (repo.provider !== 'github') {
    return { ok: false, status: 400, error: 'GitHub Actions deploys require a GitHub repository.' };
  }

  const src = createRepoSource(repo.provider, { owner: repo.owner, repo: repo.repo, host: repo.host, token }, makeRepoFetch());
  const base = repo.defaultBranch || (await src.getDefaultBranch().catch(() => 'main'));

  const workflow = renderDeployWorkflow({
    apiOrigin: opts.apiOrigin,
    subdomain: opts.subdomain ?? null,
    distDir: opts.distDir,
    branch: base,
  });

  const res = await commitFileToRepo({
    provider: repo.provider, host: repo.host, owner: repo.owner, repo: repo.repo, token,
    branch: base, base,
    path: DEPLOY_WORKFLOW_PATH,
    content: workflow,
    message: 'Builderforce: add deploy workflow',
  });
  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      // The common cause is a credential without `workflow` scope — GitHub
      // refuses workflow-file writes without it, and the raw error doesn't say so.
      error: 'Could not write the workflow file. The GitHub credential needs the `workflow` scope '
        + '(a fine-grained token needs Contents: read & write plus Workflows: read & write).',
    };
  }

  return { ok: true, path: DEPLOY_WORKFLOW_PATH, branch: base, workflow };
}

export async function getRepoStatus(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<{ linked: boolean; repoId?: string; owner?: string; repo?: string; provider?: string; lastSyncedRef?: string | null; lastSyncedAt?: string | null }> {
  const db = buildDatabase(env);
  const repos = await db
    .select()
    .from(projectRepositories)
    .where(and(eq(projectRepositories.projectId, projectId), eq(projectRepositories.tenantId, tenantId)));
  const def = repos.find((r) => r.isDefault) ?? repos[0];
  if (!def) return { linked: false };
  return {
    linked: true,
    repoId: def.id,
    owner: def.owner,
    repo: def.repo,
    provider: def.provider,
    lastSyncedRef: def.lastSyncedRef,
    lastSyncedAt: def.lastSyncedAt ? def.lastSyncedAt.toISOString() : null,
  };
}
