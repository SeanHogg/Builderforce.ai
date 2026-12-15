/**
 * Agent World's "Open on GitHub" for a replayed commit. The webview sends only the commit sha; the host builds the URL from
 * the workspace's own `origin` remote, so a webview can never name the page that opens (no open redirect).
 */
import type { GitContext } from "../git/gitContext";

/** A full or abbreviated git object id: hex only, so it is safe to put in a path. */
const SHA = /^[0-9a-f]{7,40}$/i;

/** The commit's page on github.com, or null when the sha is malformed or the remote is not a GitHub repository. */
export function commitUrlOnGithub(git: Pick<GitContext, "host" | "owner" | "repo">, sha: unknown): string | null {
  if (typeof sha !== "string" || !SHA.test(sha)) return null;
  if (git.host?.toLowerCase() !== "github.com" || !git.owner || !git.repo) return null;
  return `https://github.com/${encodeURIComponent(git.owner)}/${encodeURIComponent(git.repo)}/commit/${sha.toLowerCase()}`;
}
