/**
 * The EGRESS policy of the cloud `web` capability: which URLs an agent may make the Worker fetch. Split out of
 * `cloudWeb.ts` (which re-exports {@link classifyWebEgress}) because it is a pure, security-critical rule set
 * with nothing to do with fetching, caching or text extraction.
 */

/** Hostnames that always resolve inside the deployment, whatever their A record says. */
const BLOCKED_HOST_SUFFIXES = ['.local', '.localhost', '.internal', '.home.arpa'];
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal']);

/** True for an IPv4 literal in a range that is not routable on the public internet:
 *  this-network, private (RFC1918), loopback, link-local (incl. the 169.254.169.254
 *  cloud metadata endpoint), CGNAT, IETF protocol assignments, benchmarking,
 *  multicast, and reserved. */
function isPrivateIPv4(octets: IPv4): boolean {
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return a >= 224; // multicast (224/4) + reserved (240/4), incl. 255.255.255.255
}

/** The four octets of an IPv4 literal — a fixed-length tuple so the range checks above
 *  can index it without a possibly-undefined guard on every octet. */
type IPv4 = [number, number, number, number];

/** Parse a dotted-quad into its octets, or null when `host` is not an IPv4 literal. */
function parseIPv4(host: string): IPv4 | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets as IPv4;
}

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

  // WHATWG `URL.hostname` KEEPS the brackets on an IPv6 literal (`[::1]`), so strip
  // them before any address matching — leaving them on silently defeated every IPv6
  // rule below.
  const host = u.hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  if (!host) return 'the URL has no host';
  if (BLOCKED_HOSTS.has(host)) return `'${host}' is a loopback/metadata host and cannot be fetched`;
  if (BLOCKED_HOST_SUFFIXES.some((s) => host.endsWith(s))) {
    return `'${host}' is an internal-network hostname and cannot be fetched`;
  }

  const v4 = parseIPv4(host);
  if (v4 && isPrivateIPv4(v4)) {
    return `'${host}' is a private/loopback/link-local address and cannot be fetched`;
  }

  if (host.includes(':')) {
    // IPv4-mapped IPv6 — judge the address it actually wraps. `URL` canonicalizes the
    // dotted form (`::ffff:169.254.169.254`) into hex groups (`::ffff:a9fe:a9fe`), so
    // BOTH spellings must be decoded or the mapped form is a trivial bypass.
    const mapped = parseMappedIPv4(host);
    if (mapped) {
      return isPrivateIPv4(mapped)
        ? `'${host}' maps to a private/loopback address and cannot be fetched`
        : null;
    }
    if (/^(::1?|0(:0){7}|0(:0){6}:1)$/.test(host)) {
      return `'${host}' is the IPv6 loopback/unspecified address and cannot be fetched`;
    }
    // fc00::/7 unique-local, fe80::/10 link-local.
    if (/^f[cd][0-9a-f]{0,2}:/.test(host)) return `'${host}' is a unique-local IPv6 address and cannot be fetched`;
    if (/^fe[89ab][0-9a-f]?:/.test(host)) return `'${host}' is a link-local IPv6 address and cannot be fetched`;
  }

  return null;
}

/** Decode an IPv4-mapped IPv6 host (`::ffff:1.2.3.4` or its canonical `::ffff:102:304`)
 *  into the IPv4 address it wraps, or null when `host` is not one. */
function parseMappedIPv4(host: string): IPv4 | null {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(host);
  if (dotted?.[1]) return parseIPv4(dotted[1]);
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (hex?.[1] && hex[2]) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
  }
  return null;
}
