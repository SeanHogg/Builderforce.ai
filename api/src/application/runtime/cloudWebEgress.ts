/**
 * The EGRESS policy of the cloud `web` capability: which URLs an agent may make the Worker fetch. Split out of
 * `cloudWeb.ts` (which re-exports {@link classifyWebEgress}) because it is a pure, security-critical rule set
 * with nothing to do with fetching, caching or text extraction.
 *
 * The host/IP classification itself lives ONCE in `infrastructure/net/ssrfGuard` ({@link classifyBlockedHost});
 * this module only adds the scheme check and the agent-facing wording.
 */
import { classifyBlockedHost, normalizeHost } from '../../infrastructure/net/ssrfGuard';

/**
 * The egress policy. Returns `null` when `rawUrl` may be fetched, else a short human
 * reason the agent sees as the tool error. Deliberately a DENY-list of address ranges
 * over an allow-list of hosts: the agent's legitimate job is reading arbitrary public
 * documentation, so hosts cannot be enumerated — but the ranges that must never be
 * reachable from an agent-controlled URL are a small, closed set.
 *
 * Caveat this cannot close: the check is on the URL's LITERAL host, so a public
 * hostname whose DNS resolves into a private range (DNS rebinding) still passes.
 * Cloudflare Workers expose no pre-connect resolved-IP hook, so that residual is
 * accepted here and mitigated by the fact that this surface has no internal services
 * peered to it. Pure → unit-testable.
 */
export function classifyWebEgress(rawUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return 'not a valid absolute URL — pass a full http(s) URL including the scheme';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    return `scheme '${u.protocol.replace(':', '')}' is not allowed — only http and https can be fetched`;
  }

  // WHATWG `URL.hostname` KEEPS the brackets on an IPv6 literal (`[::1]`); normalizeHost strips
  // them (and a trailing root dot) before any address matching.
  const host = normalizeHost(u.hostname);
  if (!host) return 'the URL has no host';

  switch (classifyBlockedHost(host)) {
    case null: return null;
    case 'name': return `'${host}' is a loopback/metadata host and cannot be fetched`;
    case 'suffix': return `'${host}' is an internal-network hostname and cannot be fetched`;
    case 'ipv4': return `'${host}' is a private/loopback/link-local address and cannot be fetched`;
    case 'ipv4-mapped': return `'${host}' maps to a private/loopback address and cannot be fetched`;
    case 'ipv6-loopback': return `'${host}' is the IPv6 loopback/unspecified address and cannot be fetched`;
    case 'ipv6-unique-local': return `'${host}' is a unique-local IPv6 address and cannot be fetched`;
    case 'ipv6-link-local': return `'${host}' is a link-local IPv6 address and cannot be fetched`;
    case 'ipv6-multicast': return `'${host}' is a multicast IPv6 address and cannot be fetched`;
    case 'ipv6-transition': return `'${host}' is a NAT64 local-use or Teredo IPv6 address and cannot be fetched`;
  }
}
