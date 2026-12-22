import { SNAPSHOT_FILE_MAX_BYTES } from '@builderforce/tool-output-policy';
import { decodeBase64Utf8, RepoSourceError } from './repoSourceBase';
import type { FetchLike, RepoSourceConfig } from './repoSourceBase';
import { readJsonResponse } from '../../shared/readJsonResponse';

export function gitLabProject(cfg: Pick<RepoSourceConfig, 'host' | 'owner' | 'repo'>) {
  const host = cfg.host?.trim() || 'gitlab.com';
  return { base: `https://${host}/api/v4`, projectId: encodeURIComponent(`${cfg.owner}/${cfg.repo}`) };
}

export function bitbucketHeaders(cfg: Pick<RepoSourceConfig, 'username' | 'token'>) {
  const auth = cfg.username ? `Basic ${btoa(`${cfg.username}:${cfg.token}`)}` : `Bearer ${cfg.token}`;
  return { Authorization: auth, 'User-Agent': 'Builderforce/1.0', Accept: 'application/json' };
}

export async function repoJson<T>(fetchFn: FetchLike, url: string, headers: Record<string, string>) {
  const res = await fetchFn(url, { headers });
  return { res, ok: res.ok, status: res.status, body: res.ok ? await readJsonResponse<T>(res) : null };
}

export function defaultBranch(provider: 'github' | 'gitlab', result: { ok: boolean; status: number; body: { default_branch?: string } | null }) {
  if (!result.ok) throw new RepoSourceError(provider, result.status, provider === 'github' ? 'repo metadata fetch failed' : 'project metadata fetch failed');
  return result.body?.default_branch ?? 'main';
}

export function snapshotText(body: { size?: number; encoding?: string; content?: string } | null): string | null {
  if (!body || (typeof body.size === 'number' && body.size > SNAPSHOT_FILE_MAX_BYTES)) return null;
  if (body.encoding !== 'base64' || typeof body.content !== 'string') return null;
  return decodeBase64Utf8(body.content.replace(/\n/g, ''));
}

/** Resolve the host on every call so rotating credentials are never captured. */
export function repoReader(base: () => string, headers: () => Record<string, string>, fetchFn: FetchLike) {
  return <T>(path: string) => repoJson<T>(fetchFn, base() + path, headers());
}
