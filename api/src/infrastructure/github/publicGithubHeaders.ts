/**
 * Headers for an UNAUTHENTICATED read of the public GitHub API (60 requests an hour per IP, so every
 * caller reads through a cache). GitHub refuses a request without a User-Agent; each caller names itself.
 * Shared by the public-releases read and the Daily AI Brief repository search.
 */
export function publicGithubHeaders(userAgent: string): Record<string, string> {
  return { Accept: 'application/vnd.github+json', 'User-Agent': userAgent };
}
