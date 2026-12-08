/**
 * Who an upstream (host) connection says it is, read off its connect request, and the
 * subset of that identity the socket carries across a hibernation (`serializeAttachment`).
 */

/** What the upstream socket carries across a hibernation. */
export type UpstreamAttachment = {
  agentHostId?: number;
  apiKey?: string;
  gates?: string | null;
};

/** The identity fields a connect request actually carried (absent = leave what the DO already holds). */
export interface UpstreamConnectIdentity {
  agentHostId?: number;
  apiKey?: string;
  /** The `gates` wire level the host declared; null for an older host that declares none. */
  gates: string | null;
}

/**
 * Extract agentHost ID and API key from the upstream connect request.
 * Prefers the Authorization: Bearer header (secure); falls back to ?key=
 * query param for backward compat with older BuilderForce Agents versions.
 */
export function readUpstreamIdentity(url: URL, request: Request | undefined): UpstreamConnectIdentity {
  // Every agent-host mount forwards here: the canonical kebab path plus the legacy
  // aliases (legacyAlias.ts). Matching only `/api/agentHosts/` left agentHostId null
  // for every real upstream, so the API client never persisted relayed chat.
  const match = url.pathname.match(/\/api\/(?:agent-hosts|agentHosts|claws|agentNodes)\/(\d+)\//);
  const headerKey = request?.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  const key = headerKey ?? url.searchParams.get('key');
  return {
    ...(match ? { agentHostId: Number(match[1]) } : {}),
    ...(key ? { apiKey: key } : {}),
    gates: url.searchParams.get('gates'),
  };
}
