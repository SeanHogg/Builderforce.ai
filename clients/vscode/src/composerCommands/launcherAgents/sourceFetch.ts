/**
 * The extension host's live-source read for the launcher's `agents` plugin (`createLocalLauncher({ fetchSource })`): the
 * page's CSP blocks third-party APIs (Hacker News), so the page asks the host, which performs the GET with Node's
 * `fetch`. The safety rules (https only, a size cap, a timeout, no redirects, no cookies or credentials, only an `Accept`
 * header) are webcontainers' source guard (`createGuardedSourceFetch`, the same policy the web Studio's page fetch uses);
 * the allowlist is the hosts of the manifest's enabled live sources (`liveSourceHosts`, shared with the web Studio), read
 * from the CURRENT manifest on every request. A manifest with no live source gets no route at all.
 */
import { createGuardedSourceFetch, type LauncherFetchSource } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { parseManifest } from "@seanhogg/builderforce-webcontainers-core/manifest";
import { liveSourceHosts } from "@builderforce/agent-workforce";

type WorkforceManifestArg = Parameters<typeof liveSourceHosts>[0];

/** The manifest text as it is now: a string, or a getter the host keeps current. */
type ManifestTextSource = string | undefined | (() => string | undefined);

/** The enabled live sources' hosts in a manifest text; unreadable or absent: none. */
function hostsOf(manifestText: string | undefined): string[] {
  if (!manifestText) return [];
  const { manifest } = parseManifest(manifestText);
  return manifest ? liveSourceHosts(manifest as unknown as WorkforceManifestArg) : [];
}

export function launcherFetchSource(source: ManifestTextSource, fetchImpl?: typeof fetch): LauncherFetchSource | undefined {
  const current = typeof source === "function" ? source : () => source;
  if (hostsOf(current()).length === 0) return undefined;
  return createGuardedSourceFetch({ allowedHosts: () => hostsOf(current()), ...(fetchImpl ? { fetchImpl } : {}) });
}

/**
 * What `host.ts` hands `createLocalLauncher` for the live-source read: `{ fetchSource }` (its allowlist read from the
 * launch's manifest text on every request) when the manifest declares an enabled live source, else nothing.
 */
export function launcherSourceOptions(request: { manifestText?: string | undefined }): { fetchSource?: LauncherFetchSource } {
  const fetchSource = launcherFetchSource(() => request.manifestText);
  return fetchSource ? { fetchSource } : {};
}
