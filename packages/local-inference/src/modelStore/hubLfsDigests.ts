/**
 * The Hugging Face API's LFS digests — the digest SOURCE an `hf-file` download is verified
 * against first (`@builderforce/model-artifact` `expectedHubFileDigest`), as bfi's `hf.rs`
 * verifies a pull: the repo tree (`GET /api/models/<repo>/tree/<revision>?recursive=1`, the SAME
 * endpoint `hf.rs` `list_repo_files` reads) lists each LFS file's `lfs.oid` (its sha256) and
 * `lfs.size`. The resolve response's `X-Linked-Etag` rarely survives the redirect to the CDN, so
 * the API is the source that holds wherever the bytes came from.
 *
 * ONE call per repo per download batch: every lookup of one repo inside the batch window shares the call. A failed
 * call (network, 4xx/5xx, a body that is not the tree) is REPORTED through the host's sink and
 * reads as "no API digest", so the download falls back to the header, then to a size check —
 * it is never refused only because the metadata API is down.
 *
 * The fetch is injected; the hub API allows CORS, so the browser store uses it too.
 */

import { cancelBodyThenThrow, lfsSha256OfEtag, type DownloadDigestSource, type HubLfsDigest } from '@builderforce/model-artifact';
import type { LocalModelSource } from '../catalog.js';
import type { ModelFetch } from './download.js';

/** The hub host every `hf-file` row resolves from (`hfResolveUrl`). */
const HUB = 'https://huggingface.co';

/** The repo tree listing bfi's `hf.rs` reads, recursive. */
export function hubTreeUrl(repo: string, revision = 'main'): string {
  return `${HUB}/api/models/${repo}/tree/${revision}?recursive=1`;
}

/** The most tree pages one read follows: a guard against a `Link` loop, far above any model repo. */
export const HUB_TREE_MAX_PAGES = 100;

/** The `rel="next"` URL of a paginated hub response (`Link: <url>; rel="next"`), if any. */
export function nextPageUrl(link: string | null | undefined): string | undefined {
  for (const part of (link ?? '').split(',')) {
    const match = /<([^>]+)>\s*;(.*)$/.exec(part.trim());
    if (match && /\brel\s*=\s*"?next"?/i.test(match[2]!)) return new URL(match[1]!, HUB).toString();
  }
  return undefined;
}

/** A repo tree as read: the LFS digests by path, and every file path it lists (LFS or not). */
interface HubTree {
  digests: Map<string, HubLfsDigest>;
  paths: Set<string>;
}

/** Every page of `repo`'s tree (following `Link: rel="next"`). THROWS on a failed call or an unreadable body. */
async function hubTree(repo: string, fetchImpl: ModelFetch, revision: string): Promise<HubTree> {
  const tree: HubTree = { digests: new Map(), paths: new Set() };
  let url: string | undefined = hubTreeUrl(repo, revision);
  for (let page = 0; url; page++) {
    if (page === HUB_TREE_MAX_PAGES) throw new Error(`hub_lfs_lookup_failed: the ${repo} tree has more than ${HUB_TREE_MAX_PAGES} pages`);
    const res = await fetchImpl(url, { credentials: 'omit' });
    // A refused page's body is released before the refusal propagates (nothing will read it).
    if (!res.ok) await cancelBodyThenThrow(res, new Error(`hub_lfs_lookup_failed: HTTP ${res.status} for ${repo}`));
    const entries: unknown = await res.json();
    if (!Array.isArray(entries)) throw new Error(`hub_lfs_lookup_failed: the ${repo} tree is not a list`);
    for (const entry of entries as Array<{ path?: unknown; size?: unknown; lfs?: { oid?: unknown; sha256?: unknown; size?: unknown } | null }>) {
      if (typeof entry?.path !== 'string') continue;
      tree.paths.add(entry.path);
      const lfs = entry.lfs;
      const sha256 = lfsSha256OfEtag(typeof lfs?.sha256 === 'string' ? lfs.sha256 : typeof lfs?.oid === 'string' ? lfs.oid : undefined);
      if (!sha256) continue;
      const size = typeof lfs?.size === 'number' ? lfs.size : typeof entry.size === 'number' ? entry.size : 0;
      tree.digests.set(entry.path, { sha256, bytes: size });
    }
    const next = nextPageUrl(res.headers.get('link'));
    // The tree is read from the hub only: a next page off the starting origin is refused, never followed.
    if (next && new URL(next).origin !== new URL(HUB).origin) {
      throw new Error(`hub_lfs_lookup_failed: the ${repo} tree's next page ${next} is off ${HUB}`);
    }
    url = next;
  }
  return tree;
}

/** The LFS digests of `repo` at `revision`, by path, over every page. THROWS on a failed call or an unreadable body. */
export async function hubLfsDigests(repo: string, fetchImpl: ModelFetch, revision = 'main'): Promise<Map<string, HubLfsDigest>> {
  return (await hubTree(repo, fetchImpl, revision)).digests;
}

/** A store's LFS digest lookup: the API digest of `path` in `repo`, or undefined (none, or the call failed and was reported). */
export type HubLfsLookup = (repo: string, path: string) => Promise<HubLfsDigest | undefined>;

/** How long one repo's tree answers every lookup: a download batch (a split GGUF's parts, one after another). */
export const HUB_LFS_BATCH_MS = 10 * 60 * 1000;

export interface HubLfsLookupOptions {
  revision?: string;
  /** How long a read tree is reused; default `HUB_LFS_BATCH_MS`. */
  batchMs?: number;
  clock?: () => number;
}

/**
 * The lookup a store holds: every lookup of one repo inside a batch window — concurrent or one
 * part after another — shares ONE API call. After the window the next batch reads the tree again,
 * so a repo that moved on is re-read. A failure is reported to `report`, never thrown, and never
 * kept: the next lookup asks again. A tree that loaded but does not list `path` at all is
 * reported too (the catalog names a file the repo no longer has); it reads as "no API digest".
 */
export function createHubLfsLookup(fetchImpl: ModelFetch, report: (error: unknown) => void, options: HubLfsLookupOptions = {}): HubLfsLookup {
  const { revision = 'main', batchMs = HUB_LFS_BATCH_MS, clock = Date.now } = options;
  const calls = new Map<string, { at: number; tree: Promise<HubTree | undefined> }>();
  return async (repo, path) => {
    const held = calls.get(repo);
    let tree = held && clock() - held.at < batchMs ? held.tree : undefined;
    if (!tree) {
      const call: Promise<HubTree | undefined> = hubTree(repo, fetchImpl, revision).catch((error: unknown) => {
        report(error);
        // Only THIS call's entry: a newer batch's call for the repo is never dropped by an older failure.
        if (calls.get(repo)?.tree === call) calls.delete(repo);
        return undefined;
      });
      tree = call;
      calls.set(repo, { at: clock(), tree: call });
    }
    const loaded = await tree;
    if (loaded && !loaded.paths.has(path)) report(new Error(`hub_lfs_path_missing: ${path} is not in the ${repo} tree`));
    return loaded?.digests.get(path);
  };
}

/** A published file to download, with the sha256 its catalog row pins, if any. */
export interface HubFile {
  repo: string;
  path: string;
  sha256?: string;
}

/** The {@link HubFile} an `hf-file` row downloads. */
export function hubFileOf({ repo, file, pin }: Extract<LocalModelSource, { kind: 'hf-file' }>): HubFile {
  return { repo, path: file, ...(pin ? { sha256: pin.sha256 } : {}) };
}

/** A hub file's digest source for `expectedDownloadDigest`: the pinned sha256, else the API digest when the lookup has one. */
export async function hubDownloadSource(
  lookup: HubLfsLookup | undefined,
  file: HubFile,
  bytes: number,
): Promise<DownloadDigestSource> {
  const lfs = file.sha256 ? { sha256: file.sha256, bytes } : await lookup?.(file.repo, file.path);
  return { hubFile: { path: file.path, bytes, ...(lfs ? { lfs } : {}) } };
}

/** What a download names itself as: an artifact file (its manifest entry) or a hub file (repo and path). */
export interface DownloadFileOf {
  artifactFile?: DownloadDigestSource['artifactFile'];
  hubFile?: HubFile;
}

/**
 * The ONE digest-source switch every host's download runs (the browser store's `downloadModel`,
 * the file store's part transfer): an artifact file is checked against its manifest entry, a hub
 * file against the hub's LFS digest (`hubDownloadSource`), anything else is unverified.
 */
export async function downloadDigestSourceOf(file: DownloadFileOf, lookup: HubLfsLookup | undefined, bytes: number): Promise<DownloadDigestSource> {
  if (file.artifactFile) return { artifactFile: file.artifactFile };
  if (file.hubFile) return hubDownloadSource(lookup, file.hubFile, bytes);
  return {};
}
