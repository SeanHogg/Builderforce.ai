/**
 * The one place a platform URL is built from the configured base and a caller's path. The session token rides every
 * request built here, so the result must stay on the base's origin: a path such as `@evil.example/x` or
 * `.evil.example/x` appended to an origin-only base would otherwise move the host, and `//evil/x` would be a
 * scheme-relative URL. Refused before any fetch.
 */
export function platformUrl(base: string, path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) {
    throw new Error(`Refused platform path ${JSON.stringify(path)}: it must start with a single "/".`);
  }
  let url: URL;
  let baseOrigin: string;
  try {
    url = new URL(base + path);
    baseOrigin = new URL(base).origin;
  } catch {
    throw new Error(`Refused platform path ${JSON.stringify(path)}: it does not form a valid URL on the platform base.`);
  }
  if (url.origin !== baseOrigin) {
    throw new Error(`Refused platform path ${JSON.stringify(path)}: it leaves the platform origin.`);
  }
  // `..` must not climb out of the base's own path prefix (e.g. `/gateway`).
  const basePath = new URL(base).pathname.replace(/\/+$/, "");
  if (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`)) {
    throw new Error(`Refused platform path ${JSON.stringify(path)}: it leaves the platform base path.`);
  }
  return url.href;
}
