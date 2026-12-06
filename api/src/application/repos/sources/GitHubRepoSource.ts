/**
 * GitHubRepoSource — read a GitHub repo via the REST API for analysis.
 * Auth: Bearer <token> (PAT / GitHub App installation token / OAuth).
 * Assumes github.com (api.github.com); GitHub Enterprise hosts are a v2 item.
 */
// SNAPSHOT_FILE_MAX_BYTES: files larger than this are skipped (protects the token budget + memory).
import { SNAPSHOT_FILE_MAX_BYTES } from '@builderforce/tool-output-policy';
import {
  type FetchLike,
  type RepoCommit,
  type RepoCommitFile,
  type RepoCommitFileStatus,
  type RepoSource,
  type RepoSourceConfig,
  type RepoTreeEntry,
  RepoSourceError,
  decodeBase64Utf8,
} from './repoSourceBase';
import { readJsonResponse } from '../../shared/readJsonResponse';

interface GhRepo { default_branch?: string }
interface GhTreeNode { path?: string; type?: string; size?: number; sha?: string }
interface GhTree { tree?: GhTreeNode[]; truncated?: boolean }

/** Cap on extra per-subtree fetches when the recursive root tree truncates —
 *  keeps the Worker subrequest budget safe on pathologically large repos. */
const MAX_SUBTREE_FETCHES = 30;
interface GhContent { content?: string; encoding?: string; size?: number }
interface GhCommit {
  sha?: string;
  commit?: { message?: string; author?: { name?: string; email?: string; date?: string } };
  author?: { login?: string } | null;
  files?: Array<{ filename?: string; status?: string }>;
}

/** GitHub's per-file `status` as the shared status (`copied` is a new path, `changed` an edit). */
export function githubFileStatus(status: string | undefined): RepoCommitFileStatus {
  switch (status) {
    case 'added': case 'copied': return 'added';
    case 'removed': return 'removed';
    case 'renamed': return 'renamed';
    default: return 'modified';
  }
}

export class GitHubRepoSource implements RepoSource {
  private readonly base: string;
  constructor(private readonly cfg: RepoSourceConfig, private readonly fetchFn: FetchLike) {
    const host = (cfg.host ?? 'github.com').trim();
    this.base = host === 'github.com' || !host ? 'https://api.github.com' : `https://${host}/api/v3`;
  }

  private get headers(): Record<string, string> {
    return {
      Authorization: `Bearer ${this.cfg.token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Builderforce/1.0',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  private get slug(): string {
    return `${encodeURIComponent(this.cfg.owner)}/${encodeURIComponent(this.cfg.repo)}`;
  }

  private async get<T>(path: string): Promise<{ ok: boolean; status: number; body: T | null }> {
    const res = await this.fetchFn(`${this.base}${path}`, { headers: this.headers });
    if (!res.ok) return { ok: false, status: res.status, body: null };
    const body = await readJsonResponse<T>(res);
    return { ok: true, status: res.status, body };
  }

  async getDefaultBranch(): Promise<string> {
    const { ok, status, body } = await this.get<GhRepo>(`/repos/${this.slug}`);
    if (!ok) throw new RepoSourceError('github', status, 'repo metadata fetch failed');
    return body?.default_branch ?? 'main';
  }

  async getLanguages(): Promise<Record<string, number>> {
    const { ok, body } = await this.get<Record<string, number>>(`/repos/${this.slug}/languages`);
    return ok && body ? body : {};
  }

  private mapNode(t: GhTreeNode): RepoTreeEntry {
    return {
      path: t.path as string,
      type: t.type === 'tree' ? 'dir' : 'file',
      bytes: typeof t.size === 'number' ? t.size : undefined,
    };
  }

  async getTree(ref: string): Promise<{ entries: RepoTreeEntry[]; truncated: boolean }> {
    const { ok, status, body } = await this.get<GhTree>(
      `/repos/${this.slug}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
    );
    if (!ok) throw new RepoSourceError('github', status, 'tree fetch failed');
    const nodes = (body?.tree ?? []).filter((t) => typeof t.path === 'string');
    if (body?.truncated !== true) {
      return { entries: nodes.map((t) => this.mapNode(t)), truncated: false };
    }

    // Truncated: GitHub's single recursive call capped out (≈100k entries / 7MB).
    // Recover coverage by listing the ROOT non-recursively, then fetching each
    // top-level directory's subtree recursively (per-subdir trees rarely
    // truncate). Bounded by MAX_SUBTREE_FETCHES so a pathological repo can't
    // exhaust the Worker subrequest budget — still-truncated is reported honestly.
    const rootRes = await this.get<GhTree>(`/repos/${this.slug}/git/trees/${encodeURIComponent(ref)}`);
    if (!rootRes.ok || !rootRes.body) {
      // Fallback failed — return the partial recursive result we already have.
      return { entries: nodes.map((t) => this.mapNode(t)), truncated: true };
    }
    const byPath = new Map<string, RepoTreeEntry>();
    const add = (n: GhTreeNode) => { if (typeof n.path === 'string') byPath.set(n.path, this.mapNode(n)); };
    nodes.forEach(add); // keep whatever the recursive call did return

    const rootNodes = (rootRes.body.tree ?? []).filter((t) => typeof t.path === 'string');
    rootNodes.forEach((n) => { add({ ...n, path: n.path }); }); // root-level files + dir markers
    const subdirs = rootNodes.filter((n) => n.type === 'tree' && typeof n.sha === 'string');

    let fetches = 0;
    let stillTruncated = false;
    for (const dir of subdirs) {
      if (fetches >= MAX_SUBTREE_FETCHES) { stillTruncated = true; break; }
      fetches += 1;
      const sub = await this.get<GhTree>(`/repos/${this.slug}/git/trees/${dir.sha}?recursive=1`);
      if (!sub.ok || !sub.body) { stillTruncated = true; continue; }
      if (sub.body.truncated === true) stillTruncated = true;
      for (const n of sub.body.tree ?? []) {
        if (typeof n.path === 'string') add({ ...n, path: `${dir.path}/${n.path}` }); // re-root under the subdir
      }
    }
    return { entries: [...byPath.values()], truncated: stillTruncated };
  }

  async getFileContent(path: string, ref: string): Promise<string | null> {
    const { ok, body } = await this.get<GhContent>(
      `/repos/${this.slug}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`,
    );
    if (!ok || !body) return null;
    if (typeof body.size === 'number' && body.size > SNAPSHOT_FILE_MAX_BYTES) return null;
    if (body.encoding !== 'base64' || typeof body.content !== 'string') return null;
    return decodeBase64Utf8(body.content.replace(/\n/g, ''));
  }

  async listCommits(ref: string, limit: number): Promise<RepoCommit[]> {
    const { ok, body } = await this.get<GhCommit[]>(
      `/repos/${this.slug}/commits?sha=${encodeURIComponent(ref)}&per_page=${Math.min(limit, 100)}`,
    );
    if (!ok || !Array.isArray(body)) return [];
    return body.map((c) => ({
      sha: c.sha ?? '',
      message: c.commit?.message ?? '',
      date: c.commit?.author?.date ?? '',
      ...(c.commit?.author?.name || c.commit?.author?.email
        ? { author: { name: c.commit.author.name ?? '', email: c.commit.author.email ?? '', ...(c.author?.login ? { login: c.author.login } : {}) } }
        : {}),
    }));
  }

  /** `GET /repos/{o}/{r}/commits/{sha}` — its `files` (GitHub lists up to 300 per commit). */
  async listCommitFiles(sha: string): Promise<RepoCommitFile[]> {
    const { ok, status, body } = await this.get<GhCommit>(`/repos/${this.slug}/commits/${encodeURIComponent(sha)}`);
    if (!ok) throw new RepoSourceError('github', status, `commit ${sha} files fetch failed`);
    return (body?.files ?? [])
      .filter((f): f is { filename: string; status?: string } => typeof f.filename === 'string' && f.filename !== '')
      .map((f) => ({ path: f.filename, status: githubFileStatus(f.status) }));
  }
}
