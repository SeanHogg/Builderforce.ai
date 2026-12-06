/**
 * GitLabRepoSource — read a GitLab project via the REST API v4 for analysis.
 * Auth: Bearer <token> (works for OAuth + PAT); GitLab also accepts
 * PRIVATE-TOKEN for PATs, so we send both headers. The project id is the
 * URL-encoded "owner/repo" path.
 */
// SNAPSHOT_FILE_MAX_BYTES: files larger than this are skipped (protects the token budget + memory).
import { SNAPSHOT_FILE_MAX_BYTES } from '@builderforce/tool-output-policy';
import {
  type FetchLike,
  type RepoCommit,
  type RepoCommitFile,
  type RepoSource,
  type RepoSourceConfig,
  type RepoTreeEntry,
  RepoSourceError,
  decodeBase64Utf8,
} from './repoSourceBase';
import { readJsonResponse } from '../../shared/readJsonResponse';

/**
 * The canonical GitLab API request headers. Both auth headers on purpose: Bearer
 * works for OAuth tokens, PRIVATE-TOKEN for a PAT. `extra` adds to or overrides the
 * defaults (e.g. a caller-specific User-Agent, Content-Type for a write).
 */
export function gitlabHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    'PRIVATE-TOKEN': token,
    'User-Agent': 'Builderforce/1.0',
    Accept: 'application/json',
    ...extra,
  };
}

interface GlProject { default_branch?: string }
interface GlTreeNode { path?: string; type?: string }
interface GlFile { content?: string; encoding?: string; size?: number }
interface GlCommit { id?: string; message?: string; created_at?: string; author_name?: string; author_email?: string }
interface GlDiff { new_path?: string; old_path?: string; new_file?: boolean; renamed_file?: boolean; deleted_file?: boolean }

/** One GitLab diff entry as the shared file row (the new path; a rename is `renamed`). */
export function gitlabCommitFile(d: GlDiff): RepoCommitFile | null {
  const path = d.new_path || d.old_path;
  if (!path) return null;
  if (d.deleted_file) return { path, status: 'removed' };
  if (d.new_file) return { path, status: 'added' };
  return { path, status: d.renamed_file ? 'renamed' : 'modified' };
}

export class GitLabRepoSource implements RepoSource {
  private readonly base: string;
  private readonly projectId: string;
  constructor(private readonly cfg: RepoSourceConfig, private readonly fetchFn: FetchLike) {
    const host = (cfg.host ?? 'gitlab.com').trim() || 'gitlab.com';
    this.base = `https://${host}/api/v4`;
    this.projectId = encodeURIComponent(`${cfg.owner}/${cfg.repo}`);
  }

  private get headers(): Record<string, string> {
    return gitlabHeaders(this.cfg.token);
  }

  private async get<T>(path: string): Promise<{ ok: boolean; status: number; body: T | null; res: Response | null }> {
    const res = await this.fetchFn(`${this.base}${path}`, { headers: this.headers });
    if (!res.ok) return { ok: false, status: res.status, body: null, res };
    const body = await readJsonResponse<T>(res);
    return { ok: true, status: res.status, body, res };
  }

  async getDefaultBranch(): Promise<string> {
    const { ok, status, body } = await this.get<GlProject>(`/projects/${this.projectId}`);
    if (!ok) throw new RepoSourceError('gitlab', status, 'project metadata fetch failed');
    return body?.default_branch ?? 'main';
  }

  async getLanguages(): Promise<Record<string, number>> {
    // GitLab returns { lang: percentage }; we keep the relative weighting.
    const { ok, body } = await this.get<Record<string, number>>(`/projects/${this.projectId}/languages`);
    return ok && body ? body : {};
  }

  async getTree(ref: string): Promise<{ entries: RepoTreeEntry[]; truncated: boolean }> {
    const entries: RepoTreeEntry[] = [];
    let page = 1;
    const maxPages = 20; // 20 * 100 = 2000 entries cap — bounds subrequests
    let truncated = false;
    // Iteration counter is the hard stop: never trust the provider's next-page
    // header to advance (a stuck value would otherwise spin).
    for (let i = 0; i < maxPages; i++) {
      const { ok, status, body, res } = await this.get<GlTreeNode[]>(
        `/projects/${this.projectId}/repository/tree?recursive=true&per_page=100&ref=${encodeURIComponent(ref)}&page=${page}`,
      );
      if (!ok) throw new RepoSourceError('gitlab', status, 'tree fetch failed');
      for (const n of body ?? []) {
        if (typeof n.path === 'string') {
          entries.push({ path: n.path, type: n.type === 'tree' ? 'dir' : 'file' });
        }
      }
      const nextRaw = res?.headers.get('x-next-page');
      const next = nextRaw ? Number(nextRaw) : NaN;
      if (!Number.isFinite(next) || next <= page) break; // no further pages / no progress
      if (i === maxPages - 1) { truncated = true; break; }
      page = next;
    }
    return { entries, truncated };
  }

  async getFileContent(path: string, ref: string): Promise<string | null> {
    const { ok, body } = await this.get<GlFile>(
      `/projects/${this.projectId}/repository/files/${encodeURIComponent(path)}?ref=${encodeURIComponent(ref)}`,
    );
    if (!ok || !body) return null;
    if (typeof body.size === 'number' && body.size > SNAPSHOT_FILE_MAX_BYTES) return null;
    if (body.encoding !== 'base64' || typeof body.content !== 'string') return null;
    return decodeBase64Utf8(body.content.replace(/\n/g, ''));
  }

  async listCommits(ref: string, limit: number): Promise<RepoCommit[]> {
    const { ok, body } = await this.get<GlCommit[]>(
      `/projects/${this.projectId}/repository/commits?ref_name=${encodeURIComponent(ref)}&per_page=${Math.min(limit, 100)}`,
    );
    if (!ok || !Array.isArray(body)) return [];
    return body.map((c) => ({
      sha: c.id ?? '',
      message: c.message ?? '',
      date: c.created_at ?? '',
      ...(c.author_name || c.author_email ? { author: { name: c.author_name ?? '', email: c.author_email ?? '' } } : {}),
    }));
  }

  /** `GET /projects/:id/repository/commits/:sha/diff` — one page of up to 100 changed files. */
  async listCommitFiles(sha: string): Promise<RepoCommitFile[]> {
    const { ok, status, body } = await this.get<GlDiff[]>(
      `/projects/${this.projectId}/repository/commits/${encodeURIComponent(sha)}/diff?per_page=100`,
    );
    if (!ok) throw new RepoSourceError('gitlab', status, `commit ${sha} diff fetch failed`);
    return (Array.isArray(body) ? body : []).map(gitlabCommitFile).filter((f): f is RepoCommitFile => f !== null);
  }
}
