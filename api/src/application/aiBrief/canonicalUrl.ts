/**
 * The Daily AI Brief dedupe key: `fingerprint = sha256(canonicalUrl)`.
 *
 * canonicalUrl is the URL with a lowercased host, no fragment, no `utm_*` query parameters and no
 * trailing slash on the path. Two feeds linking the same page therefore collapse to one item.
 */

/** Canonical form of an http(s) URL, or null when it is not one. */
export function canonicalUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_')) url.searchParams.delete(key);
  }
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '';
  const query = url.searchParams.toString();
  // `URL` already lowercases the host.
  return `${url.protocol}//${url.host}${path}${query ? `?${query}` : ''}`;
}

/** Hex sha256 of a string (Web Crypto, available in Workers and Node). */
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The dedupe fingerprint of a URL, or null when it has no canonical form. */
export async function fingerprintUrl(raw: string): Promise<string | null> {
  const canonical = canonicalUrl(raw);
  return canonical === null ? null : sha256Hex(canonical);
}
