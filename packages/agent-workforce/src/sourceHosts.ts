/**
 * The hosts a launch's live sources may reach: the one allowlist every host's source fetch is limited to (the VS Code
 * extension's launcher handler, the web Studio's browser run). Derived from the manifest — the hosts of the
 * `capabilities.intelligence` sources that are `enabled: true`, resolved through their connectors' declared `hosts` —
 * so a source that is off, or whose connector is unknown, widens nothing.
 */
import { BUILTIN_CONNECTORS, type SourceConnector, type SourceFetch } from "./intel.js";
import { readWorkforce, type WorkforceManifest } from "./org.js";

/**
 * A {@link SourceFetch} that only reaches `hosts` over https (no credentials in the URL, no port): for a host that may call
 * `fetch` itself (the web Studio, whose sources send CORS headers). Anything else is refused before a request is made.
 */
export function restrictSourceFetch(fetchSource: SourceFetch, hosts: readonly string[]): SourceFetch {
  const allowed = new Set(hosts.map((host) => host.toLowerCase()));
  return (url, init) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return Promise.reject(new Error("The source URL is not valid."));
    }
    if (target.protocol !== "https:" || target.username || target.password || target.port) return Promise.reject(new Error("Only plain https sources are allowed."));
    if (!allowed.has(target.hostname)) return Promise.reject(new Error(`The host ${target.hostname} is not a declared live source.`));
    return fetchSource(target.href, init);
  };
}

/**
 * The web Studio's source fetch: the page's own `fetch` (its CSP allows https and the sources' APIs send CORS headers),
 * limited to {@link liveSourceHosts} of the manifest and sent with no credentials. `undefined` when the manifest declares
 * no enabled live source, so a live source stays `unavailable` rather than reaching anywhere.
 */
export function pageFetchSource(manifest: WorkforceManifest, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): SourceFetch | undefined {
  const hosts = liveSourceHosts(manifest);
  if (hosts.length === 0) return undefined;
  return restrictSourceFetch((url, init) => fetchImpl(url, { ...init, method: "GET", credentials: "omit", redirect: "error" }), hosts);
}

export function liveSourceHosts(manifest: WorkforceManifest, connectors: readonly SourceConnector[] = BUILTIN_CONNECTORS): string[] {
  const byId = new Map(connectors.map((connector) => [connector.id, connector]));
  const hosts = new Set<string>();
  for (const source of readWorkforce(manifest).sources) {
    if (!source.enabled) continue;
    const connector = byId.get(source.connector);
    if (!connector?.network) continue;
    for (const host of connector.hosts ?? []) hosts.add(host.toLowerCase());
  }
  return [...hosts];
}
