/**
 * readRepoContents — read a file's contents and list the repo tree via the
 * provider REST API, server-side with the tenant's decrypted token.
 *
 * These back the cloud agent's read tools (`read_file` / `list_files`) so the
 * Worker loop — which has no filesystem — can inspect an EXISTING codebase before
 * editing it, instead of only writing fresh files. `read_file`/`list_files` work
 * for GitHub, GitLab, and Bitbucket Cloud (non-GitHub via the shared RepoSource);
 * `searchRepoCode`/`compare` remain GitHub-only (no cross-provider code-search /
 * compare equivalent yet). Never throws.
 */
import { normalizeScopeDir, isUnderScopeDir, selectPathsWithinCap } from '@builderforce/code/walk';
import { buildGitApiBaseUrl } from './gitProxy';
import { bitbucketServerPathString, resolveRepoApiTarget } from './repoApiTarget';
import { capContent, createRepoSource, makeRepoFetch, readSourceFile, type FetchLike, type RepoFileRead, type TruncationReason } from './sources/RepoSource';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { readJsonResponse } from '../shared/readJsonResponse';

export interface RepoReadContext {
  provider: string;
  host: string | null;
  owner: string;
  repo: string;
  token: string;
  /** Branch/ref to read from. */
  ref: string;
  /**
   * Every provider call of `readRepoFile` / `listRepoTree` goes through this when set
   * (pages and fallbacks included) — a caller's call budget. Default: the vendor fetch.
   */
  fetch?: FetchLike;
  /** Bitbucket Server: at most this many `/browse` pages per file (default: the source's own limit). */
  browsePageLimit?: number;
  /**
   * Cap on one `readRepoFile` result (default {@link MAX_FILE_CHARS}). The default
   * protects a MODEL's context; a server-side parser that never hands the text to a
   * model (the roadmap register — ROADMAP.md is ~107k chars) raises it.
   */
  maxFileChars?: number;
}

/** The repo source of `ctx` (GitLab / Bitbucket), its calls through `ctx.fetch` when given. */
export function sourceOf(ctx: RepoReadContext) {
  return createRepoSource(
    ctx.provider,
    { owner: ctx.owner, repo: ctx.repo, host: ctx.host, token: ctx.token, maxBrowsePages: ctx.browsePageLimit },
    ctx.fetch ?? makeRepoFetch(),
  );
}

/** A GitHub call, through `ctx.fetch` when given. */
const githubCall = (ctx: RepoReadContext, url: string, init: RequestInit): Promise<Response> => (ctx.fetch ?? fetch)(url, init);

/** Cap on a single file read so one huge file can't blow the model's context. */
const MAX_FILE_CHARS = 60_000;
/** Cap on the tree listing so a giant monorepo can't blow the context/budget. */
const MAX_TREE_ENTRIES = 400;

export type ReadFileResult =
  | { ok: true; path: string; content: string; truncated: boolean; truncatedReason?: TruncationReason }
  | { ok: false; reason: string };

/** A whole or partial read as a ReadFileResult, held to MAX_FILE_CHARS (`capContent`). */
function fileResult(path: string, read: RepoFileRead, cap = MAX_FILE_CHARS): ReadFileResult {
  return { ok: true, path, ...capContent(read, cap) };
}

export type ListFilesResult =
  | { ok: true; paths: string[]; truncated: boolean }
  | { ok: false; reason: string };

export type SearchCodeResult =
  | { ok: true; matches: Array<{ path: string; fragments: string[] }>; total: number; truncated: boolean }
  | { ok: false; reason: string };

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'BuilderForce-Read/1.0',
  };
}

/** UTF-8-safe base64 decode (GitHub returns base64 with embedded newlines). */
function fromBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export async function readRepoFile(ctx: RepoReadContext, path: string): Promise<ReadFileResult> {
  if (!path) return { ok: false, reason: 'path is required' };
  // GitLab/Bitbucket route through the shared (tested) RepoSource.getFileContent;
  // GitHub keeps its richer inline path below (no-regression). [1248]
  if (ctx.provider !== 'github') {
    try {
      // A paged source says when its read stopped short (`readFile`); that is truncation too.
      const file = await readSourceFile(sourceOf(ctx), path, ctx.ref);
      if (file == null) return { ok: false, reason: `file not found on ${ctx.ref}: ${path}` };
      return fileResult(path, file, ctx.maxFileChars);
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : `read not implemented for provider '${ctx.provider}'` };
    }
  }
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  const url = `${apiBase}/repos/${ctx.owner}/${ctx.repo}/contents/${encodeURIComponent(path)}?ref=${encodeURIComponent(ctx.ref)}`;
  const res = await githubCall(ctx, url, { headers: ghHeaders(ctx.token) }).catch(() => null);
  if (!res) return { ok: false, reason: 'read request failed (network)' };
  if (res.status === 404) return { ok: false, reason: `file not found on ${ctx.ref}: ${path}` };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `GitHub ${res.status}: ${t.slice(0, 160)}` }; }
  const json = (await readJsonResponse(res)) as { content?: string; encoding?: string; type?: string } | null;
  if (!json || json.type !== 'file' || typeof json.content !== 'string') {
    return { ok: false, reason: `not a readable file: ${path}` };
  }
  // Over 1 MB the contents API returns `content: ""` with `encoding: "none"` — an empty
  // string here would read as an empty FILE, not as a file this endpoint cannot serve.
  if (json.encoding === 'none') return { ok: false, reason: 'file too large for the contents API' };
  return fileResult(path, { content: json.encoding === 'base64' ? fromBase64Utf8(json.content) : json.content, truncated: false }, ctx.maxFileChars);
}

/**
 * Search the repo for a literal string/symbol across ALL files in ONE request via
 * GitHub's indexed code search — the cloud agent's missing "grep". Without this
 * the (shell-less) Worker loop has to read files one-by-one to find a reference,
 * which burns the step budget and leads to band-aid edits when it can't confirm.
 *
 * Scope caveat (surfaced to the model in the tool description): code search hits
 * GitHub's index of the repo's DEFAULT branch, so very-recently-pushed code may
 * lag and 0 results means "not in the indexed codebase" — confirm a specific file
 * with read_file when in doubt. `ctx.ref` is accepted for signature parity but
 * unused (the index isn't branch-scoped). Never throws.
 */
/** GitLab project blob search (`scope=blobs`). Each hit carries the matching
 *  `data` snippet; group by path. Additive — GitHub keeps its richer path. */
async function gitlabSearchCode(ctx: RepoReadContext, query: string, opts?: { maxResults?: number; path?: string }): Promise<SearchCodeResult> {
  if (!query.trim()) return { ok: false, reason: 'query is required' };
  let apiBase: string;
  try { apiBase = buildGitApiBaseUrl('gitlab', ctx.host); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : `search not implemented for provider '${ctx.provider}'` }; }
  const perPage = Math.min(Math.max(opts?.maxResults ?? 30, 1), 50);
  const projectId = encodeURIComponent(`${ctx.owner}/${ctx.repo}`);
  const url = `${apiBase}/projects/${projectId}/search?scope=blobs&search=${encodeURIComponent(query)}&per_page=${perPage}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${ctx.token}`, Accept: 'application/json' } }).catch(() => null);
  if (!res) return { ok: false, reason: 'search request failed (network)' };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `GitLab ${res.status}: ${t.slice(0, 160)}` }; }
  const items = (await readJsonResponse(res)) as Array<{ path?: string; data?: string }> | null;
  const byPath = new Map<string, { path: string; fragments: string[] }>();
  for (const it of items ?? []) {
    const path = it.path ?? '';
    if (!path) continue;
    const frag = (it.data ?? '').trim();
    const existing = byPath.get(path);
    if (existing) { if (frag && existing.fragments.length < 3) existing.fragments.push(frag); }
    else byPath.set(path, { path, fragments: frag ? [frag] : [] });
  }
  // GitLab basic blob search has no reliable `path:` qualifier (advanced-search is
  // instance-dependent), so a subdirectory scope is applied as a prefix filter here —
  // in the ONE search function, not the caller. When scoped, do NOT report `truncated`:
  // a client-side filter over a relevance-ranked page can't prove more scoped matches
  // exist, and a `truncated:true` here would loop the agent into "narrow further" when
  // it already scoped (the same false signal the GitHub path fixes server-side).
  const scopeDir = normalizeScopeDir(opts?.path);
  let matches = [...byPath.values()];
  if (scopeDir) matches = matches.filter((m) => isUnderScopeDir(m.path, scopeDir));
  matches = matches.slice(0, perPage);
  return { ok: true, matches, total: matches.length, truncated: scopeDir ? false : (items?.length ?? 0) >= perPage };
}

export async function searchRepoCode(
  ctx: RepoReadContext,
  query: string,
  opts?: { maxResults?: number; path?: string },
): Promise<SearchCodeResult> {
  if (ctx.provider === 'gitlab') return gitlabSearchCode(ctx, query, opts);
  // Bitbucket code search is workspace-scoped (not repo-scoped) + must be enabled
  // on the workspace — deferred until validatable. Other non-GitHub → unsupported.
  if (ctx.provider !== 'github') return { ok: false, reason: `search not implemented for provider '${ctx.provider}'` };
  if (!query.trim()) return { ok: false, reason: 'query is required' };
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  const perPage = Math.min(Math.max(opts?.maxResults ?? 30, 1), 50);
  // Scope to a subdirectory SERVER-SIDE via GitHub's `path:` qualifier — NOT by
  // post-filtering globally-ranked hits. A client-side post-filter over the capped
  // top-N silently dropped a subdir's real matches for a common term (they ranked
  // below the cap) AND carried the pre-filter `truncated` flag, producing the
  // nonsensical `total:0, truncated:true` that looped agents into "re-run narrower"
  // when they had already narrowed. Pushing `path:` into the query makes total_count,
  // items, and truncated all reflect the subtree actually searched.
  const scopeDir = normalizeScopeDir(opts?.path);
  const scopeQualifier = scopeDir ? ` path:${scopeDir}` : '';
  // GitHub's REST /search/code has NO boolean `OR` operator: a quoted query is an
  // exact-phrase match. So a model's natural compound query ("a OR b OR c") would
  // be matched verbatim — including the literal " OR "s — and return 0 for every
  // realistic search, leaving the agent blind. Split on " OR " and union the hits;
  // the common single-term case still runs exactly one request. Cap the fan-out so
  // a sprawling query can't burn GitHub's tight code-search rate limit.
  const terms = query.split(/\s+OR\s+/i).map((t) => t.trim()).filter(Boolean).slice(0, 5);
  const reqs = terms.map(async (term) => {
    // Quote each term so GitHub matches the literal token sequence, scoped to the repo
    // (and to the subdirectory when a `path` scope was requested).
    const q = `${JSON.stringify(term)} repo:${ctx.owner}/${ctx.repo}${scopeQualifier}`;
    const url = `${apiBase}/search/code?q=${encodeURIComponent(q)}&per_page=${perPage}`;
    const res = await fetch(url, {
      headers: { ...ghHeaders(ctx.token), Accept: 'application/vnd.github.text-match+json' },
    }).catch(() => null);
    if (!res) return { reason: 'search request failed (network)' as const };
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      return { reason: `GitHub ${res.status}: ${t.slice(0, 160)}` };
    }
    const json = (await readJsonResponse(res)) as {
      total_count?: number;
      items?: Array<{ path?: string; text_matches?: Array<{ fragment?: string }> }>;
    } | null;
    return { items: json?.items ?? [], total: json?.total_count ?? 0 };
  });
  const results = await Promise.all(reqs);
  // If every term's request failed (not just returned 0), surface the error.
  if (results.every((r) => 'reason' in r)) {
    return { ok: false, reason: (results[0] as { reason: string }).reason };
  }
  // Union by path, keeping the first fragments seen for each file.
  const byPath = new Map<string, { path: string; fragments: string[] }>();
  let totalCount = 0;
  for (const r of results) {
    if ('reason' in r) continue;
    totalCount += r.total;
    for (const it of r.items) {
      const path = it.path ?? '';
      if (!path || byPath.has(path)) continue;
      byPath.set(path, {
        path,
        fragments: (it.text_matches ?? []).map((m) => (m.fragment ?? '').trim()).filter(Boolean).slice(0, 3),
      });
    }
  }
  const matches = [...byPath.values()].slice(0, perPage);
  // total_count is per-term and double-counts files matching multiple terms; the
  // deduped match count is the honest floor for "is it truncated".
  const total = Math.max(totalCount, matches.length);
  return { ok: true, matches, total, truncated: total > matches.length };
}

export type BranchDiffEntry = { path: string; status: 'added' | 'modified' | 'removed' | 'renamed' | string };
export type BranchDiffResult =
  | { ok: true; files: BranchDiffEntry[]; truncated: boolean }
  | { ok: false; reason: string };

/** Cap on the diff listing so a sprawling branch can't blow the context/budget. */
const MAX_DIFF_ENTRIES = 100;

/**
 * List the files a ticket branch has changed relative to its base, via GitHub's
 * compare API (`base...branch`). This is what makes a *re-run* aware of what a
 * PRIOR pass already committed: the agent loop can then reconcile (and delete
 * dead/stub files) instead of blindly appending. A missing branch (first run, no
 * commits yet) returns an empty list, not an error. `ctx.ref` is unused here (the
 * range is explicit). Never throws.
 */
/** GitLab branch diff via the Repository Compare API (`from`=base, `to`=branch).
 *  Maps GitLab's per-diff flags to the same status union. Additive — GitHub keeps
 *  its inline path. A 404 (branch not yet pushed) is a clean empty first run. */
async function gitlabBranchDiff(ctx: RepoReadContext, base: string, branch: string): Promise<BranchDiffResult> {
  if (base.trim() === branch.trim()) return { ok: true, files: [], truncated: false };
  let apiBase: string;
  try { apiBase = buildGitApiBaseUrl('gitlab', ctx.host); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : `compare not implemented for provider '${ctx.provider}'` }; }
  const projectId = encodeURIComponent(`${ctx.owner}/${ctx.repo}`);
  const url = `${apiBase}/projects/${projectId}/repository/compare?from=${encodeURIComponent(base)}&to=${encodeURIComponent(branch)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${ctx.token}`, Accept: 'application/json' } }).catch(() => null);
  if (!res) return { ok: false, reason: 'compare request failed (network)' };
  if (res.status === 404) return { ok: true, files: [], truncated: false };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `GitLab ${res.status}: ${t.slice(0, 160)}` }; }
  const json = (await readJsonResponse(res)) as { diffs?: Array<{ new_path?: string; old_path?: string; new_file?: boolean; deleted_file?: boolean; renamed_file?: boolean }> } | null;
  let files = (json?.diffs ?? [])
    .map((d): BranchDiffEntry | null => {
      const path = (d.deleted_file ? d.old_path : d.new_path) ?? d.new_path ?? d.old_path;
      if (!path) return null;
      const status: BranchDiffEntry['status'] = d.new_file ? 'added' : d.deleted_file ? 'removed' : d.renamed_file ? 'renamed' : 'modified';
      return { path, status };
    })
    .filter((f): f is BranchDiffEntry => f !== null);
  const truncated = files.length > MAX_DIFF_ENTRIES;
  if (truncated) files = files.slice(0, MAX_DIFF_ENTRIES);
  return { ok: true, files, truncated };
}

/**
 * Bitbucket branch diff, BOTH editions.
 *
 * The two are the same operation behind unrelated endpoints and envelopes:
 *   • Cloud  `/diffstat/{branch}..{base}` → `values: [{ status, new.path, old.path }]`
 *   • Server `/compare/changes?from={branch}&to={base}` → `values: [{ path.toString, type }]`
 *     with SCREAMING type names (`ADD` / `DELETE` / `MOVE`) and offset pagination.
 * Both map onto the one `BranchDiffEntry` union here, so `listBranchDiff`'s caller —
 * the re-run reconciliation that decides which files a prior pass already committed —
 * cannot tell which edition answered. One page covers MAX_DIFF_ENTRIES on both.
 */
function bitbucketDiffEntry(v: {
  status?: string; type?: string;
  new?: { path?: string } | null; old?: { path?: string } | null;
  path?: { toString?: string } | null;
}): BranchDiffEntry | null {
  // Server nests the path in an object whose `toString` is a FIELD, not a method —
  // reading it naively yields Object.prototype.toString, so it goes through the ONE
  // guarded reader.
  const path = v.new?.path ?? v.old?.path ?? bitbucketServerPathString(v.path);
  if (!path) return null;
  const raw = (v.status ?? v.type ?? '').toUpperCase();
  const status: BranchDiffEntry['status'] =
    raw === 'ADDED' || raw === 'ADD' ? 'added'
      : raw === 'REMOVED' || raw === 'DELETE' ? 'removed'
        : raw === 'RENAMED' || raw === 'MOVE' ? 'renamed'
          : 'modified';
  return { path, status };
}

async function bitbucketBranchDiff(ctx: RepoReadContext, base: string, branch: string): Promise<BranchDiffResult> {
  if (base.trim() === branch.trim()) return { ok: true, files: [], truncated: false };
  let api: ReturnType<typeof resolveRepoApiTarget>;
  try { api = resolveRepoApiTarget(ctx); } catch (e) { return { ok: false, reason: e instanceof Error ? e.message : `compare not implemented for provider '${ctx.provider}'` }; }
  const url = api.flavor === 'bitbucket-server'
    ? `${api.repoBase}/compare/changes?from=${encodeURIComponent(branch)}&to=${encodeURIComponent(base)}&limit=${MAX_DIFF_ENTRIES + 1}`
    : `${api.repoBase}/diffstat/${encodeURIComponent(branch)}..${encodeURIComponent(base)}?pagelen=100`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${ctx.token}`, Accept: 'application/json' } }).catch(() => null);
  if (!res) return { ok: false, reason: 'compare request failed (network)' };
  if (res.status === 404) return { ok: true, files: [], truncated: false };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `Bitbucket ${res.status}: ${t.slice(0, 160)}` }; }
  const json = (await readJsonResponse(res)) as { values?: Array<Parameters<typeof bitbucketDiffEntry>[0]> } | null;
  let files = (json?.values ?? [])
    .map(bitbucketDiffEntry)
    .filter((f): f is BranchDiffEntry => f !== null);
  const truncated = files.length > MAX_DIFF_ENTRIES;
  if (truncated) files = files.slice(0, MAX_DIFF_ENTRIES);
  return { ok: true, files, truncated };
}

export async function listBranchDiff(ctx: RepoReadContext, base: string, branch: string): Promise<BranchDiffResult> {
  if (ctx.provider === 'gitlab') return gitlabBranchDiff(ctx, base, branch);
  if (ctx.provider === 'bitbucket') return bitbucketBranchDiff(ctx, base, branch);
  if (ctx.provider !== 'github') return { ok: false, reason: `compare not implemented for provider '${ctx.provider}'` };
  if (base.trim() === branch.trim()) return { ok: true, files: [], truncated: false };
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  const range = `${encodeURIComponent(base)}...${encodeURIComponent(branch)}`;
  const url = `${apiBase}/repos/${ctx.owner}/${ctx.repo}/compare/${range}`;
  const res = await fetch(url, { headers: ghHeaders(ctx.token) }).catch(() => null);
  if (!res) return { ok: false, reason: 'compare request failed (network)' };
  // 404 = the branch doesn't exist yet (no prior commits) — a clean first run.
  if (res.status === 404) return { ok: true, files: [], truncated: false };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `GitHub ${res.status}: ${t.slice(0, 160)}` }; }
  const json = (await readJsonResponse(res)) as { files?: Array<{ filename?: string; status?: string }> } | null;
  let files = (json?.files ?? [])
    .filter((f) => typeof f.filename === 'string')
    .map((f) => ({ path: f.filename as string, status: (f.status ?? 'modified') as BranchDiffEntry['status'] }));
  const truncated = files.length > MAX_DIFF_ENTRIES;
  if (truncated) files = files.slice(0, MAX_DIFF_ENTRIES);
  return { ok: true, files, truncated };
}

/**
 * Slice a tree listing. A glob is applied BEFORE the cap so a match past the
 * first {@link MAX_TREE_ENTRIES} paths is not dropped. Without a glob the
 * previous slice is unchanged — unscoped callers (audit, import) must not
 * start seeing a provider `truncated` flag they previously ignored.
 */
function finishTreeListing(
  paths: string[],
  subPath: string | undefined,
  glob: string | undefined,
  sourceTruncated: boolean,
): { paths: string[]; truncated: boolean } {
  if (glob && glob.trim()) {
    return selectPathsWithinCap(paths, {
      glob,
      scopeDir: subPath,
      cap: MAX_TREE_ENTRIES,
      sourceTruncated,
    });
  }
  const overCap = paths.length > MAX_TREE_ENTRIES;
  // A provider tree that GitHub/GitLab already cut off is incomplete even when
  // the surviving paths fit the cap. Callers (import, audit) already treat
  // `truncated` as "this is not the whole tree".
  return { paths: overCap ? paths.slice(0, MAX_TREE_ENTRIES) : paths, truncated: overCap || sourceTruncated };
}

export async function listRepoFiles(ctx: RepoReadContext, subPath?: string, glob?: string): Promise<ListFilesResult> {
  const tree = await listRepoTree(ctx);
  if (!tree.ok) return tree;
  const prefix = normalizeScopeDir(subPath);
  const paths = tree.paths.filter((p) => isUnderScopeDir(p, prefix));
  return { ok: true, ...finishTreeListing(paths, subPath, glob, tree.truncated) };
}

/**
 * Every file path of the repo at `ctx.ref` in ONE provider listing, uncapped — for a
 * caller that filters the tree itself (blueprint sources). `truncated` means the
 * listing is incomplete: the provider cut it (a GitHub tree past its own limit), or the
 * source stopped paging at its page limit — never the 400-entry cap `listRepoFiles`
 * applies. A page `ctx.fetch` refuses fails the listing. A paged provider (GitLab, Bitbucket) costs
 * one call per page.
 */
export async function listRepoTree(ctx: RepoReadContext): Promise<ListFilesResult> {
  // GitLab/Bitbucket via the shared RepoSource.getTree (which also recovers
  // truncated GitHub trees); GitHub keeps its inline path below (no-regression). [1248]
  if (ctx.provider !== 'github') {
    try {
      const { entries, truncated: sourceTruncated } = await sourceOf(ctx).getTree(ctx.ref);
      return { ok: true, paths: entries.filter((e) => e.type === 'file').map((e) => e.path), truncated: sourceTruncated === true };
    } catch (e) {
      return { ok: false, reason: e instanceof Error ? e.message : `list not implemented for provider '${ctx.provider}'` };
    }
  }
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  // The ref lives in the path here (not a query param); a branch like
  // "builderforce/task-12" must keep its slash, so encode segments individually.
  const refPath = ctx.ref.split('/').map(encodeURIComponent).join('/');
  const url = `${apiBase}/repos/${ctx.owner}/${ctx.repo}/git/trees/${refPath}?recursive=1`;
  const res = await githubCall(ctx, url, { headers: ghHeaders(ctx.token) }).catch(() => null);
  if (!res) return { ok: false, reason: 'list request failed (network)' };
  if (!res.ok) { const t = await res.text().catch(() => ''); return { ok: false, reason: `GitHub ${res.status}: ${t.slice(0, 160)}` }; }
  const json = (await readJsonResponse(res)) as { tree?: Array<{ path?: string; type?: string }>; truncated?: boolean } | null;
  const paths = (json?.tree ?? [])
    .filter((n) => n.type === 'blob' && typeof n.path === 'string')
    .map((n) => n.path as string);
  return { ok: true, paths, truncated: json?.truncated === true };
}

export type CommitShaResult = { ok: true; sha: string } | { ok: false; reason: string };
export type RepoTarballResult = { ok: true; body: ReadableStream<Uint8Array> } | { ok: false; reason: string };

/** Network failure → a typed miss, reported (never swallowed) so a flaky git API is visible. */
async function githubFetch(url: string, init: RequestInit, operation: string): Promise<Response | null> {
  try {
    return await fetch(url, init);
  } catch (error) {
    reportCaughtError(error, { source: 'application/repos/readRepoContents.ts', operation, level: 'warning', context: { url } });
    return null;
  }
}

/** A response body as text; a body that fails mid-read is reported and reads as ''. */
async function readText(res: Response, operation: string): Promise<string> {
  try {
    return await res.text();
  } catch (error) {
    reportCaughtError(error, { source: 'application/repos/readRepoContents.ts', operation, level: 'warning', context: { status: res.status } });
    return '';
  }
}

/**
 * The commit sha `ctx.ref` points at — what content-addressed caches (the cloud repo
 * map's R2 graph) key on, so a moved branch is a new key and an unmoved one a hit.
 * GitHub only (the tarball below is GitHub-only too). Never throws.
 */
export async function resolveRepoCommitSha(ctx: RepoReadContext): Promise<CommitShaResult> {
  if (ctx.provider !== 'github') return { ok: false, reason: `commit lookup not implemented for provider '${ctx.provider}'` };
  if (!ctx.ref) return { ok: false, reason: 'ref is required' };
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  const url = `${apiBase}/repos/${ctx.owner}/${ctx.repo}/commits/${ctx.ref.split('/').map(encodeURIComponent).join('/')}`;
  const res = await githubFetch(url, { headers: { ...ghHeaders(ctx.token), Accept: 'application/vnd.github.sha' } }, 'resolveRepoCommitSha');
  if (!res) return { ok: false, reason: 'commit lookup failed (network)' };
  const body = (await readText(res, 'resolveRepoCommitSha')).trim();
  if (!res.ok) return { ok: false, reason: `GitHub ${res.status}: ${body.slice(0, 160)}` };
  return /^[0-9a-f]{40}$/i.test(body) ? { ok: true, sha: body.toLowerCase() } : { ok: false, reason: 'GitHub returned no commit sha' };
}

/**
 * The repository at `sha` as ONE gzip'd tarball stream (`GET /repos/{o}/{r}/tarball/{ref}`)
 * — one request for the whole tree, where per-file contents reads would cost one each.
 * The caller decompresses and reads it as it arrives. GitHub only. Never throws.
 */
export async function fetchRepoTarball(ctx: RepoReadContext, sha: string): Promise<RepoTarballResult> {
  if (ctx.provider !== 'github') return { ok: false, reason: `tarball not implemented for provider '${ctx.provider}'` };
  const apiBase = buildGitApiBaseUrl(ctx.provider, ctx.host);
  const res = await githubFetch(`${apiBase}/repos/${ctx.owner}/${ctx.repo}/tarball/${encodeURIComponent(sha)}`, { headers: ghHeaders(ctx.token), redirect: 'follow' }, 'fetchRepoTarball');
  if (!res) return { ok: false, reason: 'tarball request failed (network)' };
  if (!res.ok || !res.body) {
    const t = res.ok ? '' : (await readText(res, 'fetchRepoTarball')).slice(0, 160);
    return { ok: false, reason: `GitHub ${res.status}${t ? `: ${t}` : ''}` };
  }
  return { ok: true, body: res.body };
}
