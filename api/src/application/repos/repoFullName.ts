/**
 * THE split of a repository's full name (`owner/repo` — a GitHub owner, a Bitbucket workspace or
 * project key) into its two parts, at the FIRST slash. Null when either side would be empty.
 * PURE. Every reader of a `fullName` (the CI branch lookup, contributor ingest, repo creation)
 * goes through this one, so they agree on what a malformed name is.
 */
export function splitRepoFullName(fullName: string): { owner: string; repo: string } | null {
  const slash = fullName.indexOf('/');
  if (slash <= 0 || slash === fullName.length - 1) return null;
  return { owner: fullName.slice(0, slash), repo: fullName.slice(slash + 1) };
}
