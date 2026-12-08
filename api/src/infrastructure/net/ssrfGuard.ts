/**
 * Shared SSRF guard for any server-side fetch of a user/model-supplied URL.
 *
 * The gateway fetches these URLs from inside the Workers runtime, so a URL that
 * points at a loopback / private / link-local / metadata address must be
 * rejected before the fetch — otherwise a caller could probe the internal
 * network or the cloud metadata endpoint (169.254.169.254).
 *
 * Consumed by the tenant MCP extension guard (https-only) and the Brain web
 * fetch tool (http+https), so the host-blocking lives here once.
 *
 * A PUBLIC hostname that DNS-resolves to a private IP (DNS rebinding) is not caught
 * by the literal checks here — that is {@link resolveAndAssertPublic}'s job, and the
 * window between resolving and connecting is narrowed by `./fetchPublic`, which runs
 * the same check again DURING the request. Read that module before changing this one.
 */

/** Reject an IPv4 literal in a loopback / private / link-local / reserved range
 *  (incl. the cloud metadata endpoint 169.254.169.254). Returns false for
 *  non-IPv4 strings so the caller falls through to hostname checks. */
export function isBlockedIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]), c = Number(m[3]), d = Number(m[4]);
  if ([a, b, c, d].some((n) => n > 255)) return true; // malformed → reject
  return (
    a === 0 ||                            // 0.0.0.0/8 "this host"
    a === 10 ||                           // 10.0.0.0/8 private
    a === 127 ||                          // 127.0.0.0/8 loopback
    (a === 169 && b === 254) ||           // 169.254.0.0/16 link-local (+ metadata)
    (a === 172 && b >= 16 && b <= 31) ||  // 172.16.0.0/12 private
    (a === 192 && b === 168) ||           // 192.168.0.0/16 private
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
    (a === 192 && b === 0 && (c === 0 || c === 2)) || // 192.0.0.0/24 IETF protocol assignments, 192.0.2.0/24 TEST-NET-1 (NOT the whole /16: 192.0.64.0/18 is public WordPress.com)
    (a === 198 && b === 51 && c === 100) || // 198.51.100.0/24 TEST-NET-2
    (a === 203 && b === 0 && c === 113) ||  // 203.0.113.0/24 TEST-NET-3
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 benchmarking
    a >= 224                              // 224.0.0.0/4 multicast + 240/4 reserved
  );
}

/** Decode an IPv4-mapped IPv6 host (`::ffff:1.2.3.4` or the canonical hex form
 *  `::ffff:102:304` that `URL` produces) into the dotted IPv4 it wraps, or null. */
function unwrapMappedIpv4(host: string): string | null {
  const dotted = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(host);
  if (dotted?.[1]) return dotted[1];
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (hex?.[1] && hex[2]) {
    const hi = parseInt(hex[1], 16);
    const lo = parseInt(hex[2], 16);
    return `${hi >> 8}.${hi & 0xff}.${lo >> 8}.${lo & 0xff}`;
  }
  return null;
}

/** Why a host is blocked. Callers that only need a yes/no use {@link isBlockedHost};
 *  callers that explain the refusal to an agent map the kind to their own wording. */
export type BlockedHostKind =
  | 'name'              // localhost / metadata hostnames
  | 'suffix'            // .local / .internal / .lan / .localhost / .home.arpa
  | 'ipv4'              // private / loopback / link-local / metadata / reserved IPv4 literal
  | 'ipv4-mapped'       // IPv4-mapped IPv6 wrapping a blocked IPv4
  | 'ipv6-loopback'     // ::1, ::, and their expanded spellings
  | 'ipv6-unique-local' // fc00::/7
  | 'ipv6-link-local';  // fe80::/10

const BLOCKED_NAMES = new Set(['localhost', 'localhost.localdomain', 'metadata', 'metadata.google.internal']);
const BLOCKED_SUFFIXES = ['.local', '.internal', '.lan', '.localhost', '.home.arpa'];

/** Lower-case, strip IPv6 brackets and a trailing root dot (`localhost.` is localhost). */
export function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

/** THE host classifier: null when `rawHost` is not blocked, else the reason. Every
 *  server-side-fetch guard (assertSafeUrl, the cloud `web` egress policy, the web
 *  security scanner, the DNS-rebinding check) goes through this one function.
 *
 *  CONTRACT: callers must pass a `URL.hostname` (or a DNS answer). A raw config
 *  string must go through `new URL()` first, because non-canonical forms such as
 *  `::ffff:127.1` are only normalised by the URL parser, not by this classifier. */
export function classifyBlockedHost(rawHost: string): BlockedHostKind | null {
  const host = normalizeHost(rawHost);
  if (BLOCKED_NAMES.has(host)) return 'name';
  if (BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return 'suffix';
  if (isBlockedIpv4(host)) return 'ipv4';
  if (host.includes(':')) {
    const wrapped = unwrapMappedIpv4(host);
    if (wrapped) return isBlockedIpv4(wrapped) ? 'ipv4-mapped' : null;
    if (/^(::1?|0(:0){7}|0(:0){6}:1)$/.test(host)) return 'ipv6-loopback';
    if (/^f[cd][0-9a-f]{0,2}:/.test(host)) return 'ipv6-unique-local';
    if (/^fe[89ab][0-9a-f]?:/.test(host)) return 'ipv6-link-local';
  }
  return null;
}

/** Reject an IPv6 literal in a loopback / link-local / unique-local / IPv4-mapped
 *  private range. Input should be lower-cased + de-bracketed. Returns false for a
 *  non-matching / non-IPv6 string — and for any host without a `:`, so a hostname
 *  such as `fdic.gov` or `fcbarcelona.com` that merely starts with `fc`/`fd` is not
 *  mistaken for a unique-local address.
 *
 *  CONTRACT: pass a `URL.hostname` (or a DNS answer); raw config strings must go
 *  through `new URL()` first, since forms like `::ffff:127.1` are only normalised
 *  by the URL parser. */
export function isBlockedIpv6(host: string): boolean {
  if (!host.includes(':')) return false;
  const wrapped = unwrapMappedIpv4(host);
  if (wrapped && isBlockedIpv4(wrapped)) return true;
  return (
    /^(::1?|0(:0){7}|0(:0){6}:1)$/.test(host) || // loopback / unspecified
    /^fe[89ab][0-9a-f]?:/.test(host) ||           // fe80::/10 link-local
    /^f[cd][0-9a-f]{0,2}:/.test(host)             // fc00::/7 unique-local
  );
}

/** True if a (already lower-cased, de-bracketed) host is an internal/loopback/
 *  private/metadata target that must never be fetched server-side. */
export function isBlockedHost(host: string): boolean {
  return classifyBlockedHost(host) !== null;
}

/** Thrown when a URL/host resolves (literally or via DNS) to a blocked address. */
export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockedUrlError';
  }
}

/**
 * Validate a server-side-fetchable URL and return the parsed {@link URL}.
 * Throws on a malformed URL, a disallowed protocol, or an internal host.
 *
 * @param allowHttp  allow `http://` in addition to `https://` (default false —
 *                   https only). The Brain web fetch sets this so a user can
 *                   paste a plain-http link.
 */
export function assertSafeUrl(rawUrl: string, opts: { allowHttp?: boolean } = {}): URL {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new Error('URL must be a valid absolute URL');
  }
  const okProtocol = u.protocol === 'https:' || (opts.allowHttp === true && u.protocol === 'http:');
  if (!okProtocol) {
    throw new Error(opts.allowHttp ? 'URL must use http:// or https://' : 'URL must use https://');
  }
  // Normalise: strip IPv6 brackets, lowercase.
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (isBlockedHost(host)) {
    throw new Error('URL must be a public host (internal/loopback/metadata addresses are not allowed)');
  }
  return u;
}

/**
 * DNS-rebinding guard (best-effort). A PUBLIC hostname that DNS-resolves to a
 * PRIVATE IP passes {@link assertSafeUrl} (which only sees the literal name) but
 * must never be fetched. The Workers runtime doesn't expose fetch-time IP pinning,
 * so we resolve the name OURSELVES over DNS-over-HTTPS (Cloudflare `dns-query`,
 * JSON), then run the same {@link isBlockedIpv4}/{@link isBlockedIpv6} range checks
 * on every answer.
 *
 * ONE call is a point-in-time check, and the runtime resolves the name again when it
 * opens the connection — so callers should not invoke this directly in front of a
 * fetch. `./fetchPublic` runs it twice, once before the request and once concurrently
 * with it, which is what makes the check span the window the connection is made in.
 * Direct use is for the cases with NO request to span (an egress audit that only
 * reports).
 *
 * FAILS OPEN by design: a DoH lookup that errors/times out does NOT block the
 * request — {@link assertSafeUrl} already rejects literal private IPs and internal
 * names, so this is a defence-in-depth layer, not the primary guard. It throws
 * {@link BlockedUrlError} ONLY when it positively resolves a private address.
 *
 * @throws {BlockedUrlError} when any resolved A/AAAA record is a private/blocked IP.
 */
export async function resolveAndAssertPublic(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  // A literal IP is already covered by assertSafeUrl — no name to resolve.
  if (isBlockedIpv4(host) || isBlockedIpv6(host) || host === 'localhost') return;

  const ips = await resolveHostIps(host);
  // Empty = the DoH lookup failed or returned nothing → fail OPEN (see doc above).
  for (const ip of ips) {
    const norm = ip.toLowerCase();
    if (isBlockedIpv4(norm) || isBlockedIpv6(norm)) {
      throw new BlockedUrlError(
        `Host ${host} resolves to a private address (${ip}) — refusing to fetch (possible DNS rebinding).`,
      );
    }
  }
}

/** Resolve a hostname's A + AAAA records via DNS-over-HTTPS. Returns [] on any
 *  failure (network error, timeout, non-OK, malformed) so callers fail OPEN. */
async function resolveHostIps(host: string): Promise<string[]> {
  const query = async (type: 'A' | 'AAAA'): Promise<string[]> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOH_TIMEOUT_MS);
    try {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        { headers: { Accept: 'application/dns-json' }, signal: controller.signal },
      );
      if (!res.ok) return [];
      const body = (await res.json()) as { Answer?: Array<{ type?: number; data?: string }> };
      // A = record type 1, AAAA = 28. Only take address answers (skip CNAME chains).
      return (body.Answer ?? [])
        .filter((a) => (type === 'A' ? a.type === 1 : a.type === 28) && typeof a.data === 'string')
        .map((a) => (a.data as string).trim());
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };
  const [a, aaaa] = await Promise.all([query('A'), query('AAAA')]);
  return [...a, ...aaaa];
}

const DOH_TIMEOUT_MS = 3_000;
