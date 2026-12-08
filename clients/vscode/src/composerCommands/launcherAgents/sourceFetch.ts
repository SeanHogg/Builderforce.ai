/**
 * The extension host's live-source read for the launcher's `agents` plugin (`createLocalLauncher({ fetchSource })`): the
 * page's CSP blocks third-party APIs (Hacker News), so the page asks the host, which performs the GET with Node's
 * `fetch`. The safety rules (https only, a size cap, a timeout, no redirects, no cookies or credentials) are the
 * launcher runtime's `createGuardedSourceFetch`; the allowlist is the hosts of the manifest's enabled live sources
 * (`liveSourceHosts`, shared with the web Studio). A manifest with no live source gets no route at all.
 */
import { createGuardedSourceFetch, type LauncherFetchSource } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { parseManifest } from "@seanhogg/builderforce-webcontainers-core/manifest";
import { liveSourceHosts } from "@builderforce/agent-workforce";

type WorkforceManifestArg = Parameters<typeof liveSourceHosts>[0];

export function launcherFetchSource(manifestText: string | undefined, fetchImpl?: typeof fetch): LauncherFetchSource | undefined {
  if (!manifestText) return undefined;
  const { manifest } = parseManifest(manifestText);
  if (!manifest) return undefined;
  const hosts = liveSourceHosts(manifest as unknown as WorkforceManifestArg);
  if (hosts.length === 0) return undefined;
  return createGuardedSourceFetch({ allowedHosts: hosts, ...(fetchImpl ? { fetchImpl } : {}) });
}
