/**
 * The hosts a launch's live sources may reach: the one allowlist every host's source fetch is limited to (the VS Code
 * extension's launcher handler, the web Studio's browser run). Derived from the manifest — the hosts of the
 * `capabilities.intelligence` sources that are `enabled: true`, resolved through their connectors' declared `hosts` —
 * so a source that is off, or whose connector is unknown, widens nothing.
 */
import { createSourceGuard } from "@seanhogg/builderforce-webcontainers/source-guard";
import { BUILTIN_CONNECTORS, type SourceConnector, type SourceFetch } from "./intel.js";
import { readWorkforce, type WorkforceManifest } from "./org.js";

/** What a host's source read answers: the wire shape of the webcontainers source guard and of `HostRelay.fetchSource`. */
export type SourceRead = (request: { url: string; headers?: Record<string, string> }, signal?: AbortSignal) => Promise<{ status: number; body: string }>;

/** A {@link SourceRead} as the connectors' `fetch`-like {@link SourceFetch} (`ok`, `status`, `json()`): the one adapter for every host's read. */
export function sourceFetchOf(read: SourceRead): SourceFetch {
  return async (url, init) => {
    const answer = await read({ url }, init?.signal);
    return { ok: answer.status >= 200 && answer.status < 300, status: answer.status, json: async () => JSON.parse(answer.body) as unknown };
  };
}

/**
 * The web Studio's source fetch: the page's own `fetch` (its CSP allows https and the sources' APIs send CORS headers),
 * through THE source guard the launcher's host handler uses (webcontainers `source-guard`: https only, no credentials, no port,
 * an exact host from {@link liveSourceHosts} of the manifest, a size cap, a timeout, no redirects, no cookies). `undefined` when
 * the manifest declares no enabled live source, so a live source stays `unavailable` rather than reaching anywhere.
 */
export function pageFetchSource(manifest: WorkforceManifest, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): SourceFetch | undefined {
  if (liveSourceHosts(manifest).length === 0) return undefined;
  return sourceFetchOf(createSourceGuard({ allowedHosts: () => liveSourceHosts(manifest), fetchImpl }));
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
