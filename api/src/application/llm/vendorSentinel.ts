/**
 * Multi-field vendor credentials travel as ONE `::`-joined string, so the registries'
 * `apiKeyFrom(env): string | null` contract stays a single value; the vendor splits it back
 * per call.
 */
import { VendorFatalError } from './vendors/types/errors';

/** The joined sentinel, or null when any field is unset (the vendor is then unbound). */
export function joinSentinel(...fields: Array<string | null | undefined>): string | null {
  return fields.every(Boolean) ? fields.join('::') : null;
}

/** Cloudflare's `<token>::<accountId>`, shared by its chat, image and embedding vendors. */
export function splitCloudflareSentinel(apiKey: string): { token: string; accountId: string } {
  const [token, accountId] = apiKey.split('::');
  if (!token || !accountId) {
    throw new VendorFatalError('cloudflare', 500, 'malformed cloudflare apiKey sentinel (expected "<token>::<accountId>")');
  }
  return { token, accountId };
}
