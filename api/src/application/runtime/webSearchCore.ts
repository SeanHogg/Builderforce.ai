/**
 * Web-search vendor PORT core — the contract every adapter in `webSearchVendors.ts` implements and the
 * safety-relevant helpers they all share: the vendor id lists, the {@link WebSearchVendor} shape, the
 * single request path ({@link searchVendorRequest}), row sanitising ({@link toSearchRow}) and the
 * per-vendor result parsers. `webSearchVendors.ts` re-exports all of it, so callers keep one import.
 *
 * Result URLs come from an untrusted third party and are handed straight to the model, which will very
 * likely `web_fetch` one. They are therefore run through the SAME {@link classifyWebEgress} egress policy
 * and dropped if they point anywhere private — a poisoned index entry must not become an SSRF lead.
 */

import type { WebSearchResult } from '@builderforce/agent-tools';
import { classifyWebEgress, fetchVendorJson, htmlToText, type JsonFetchResult } from './cloudWeb';

/** Vendor ids that need a KEY. Each MUST also exist as an `integration_provider` enum
 *  value, because that is where the tenant's key is stored (migration 0413, 1121).
 *
 *  Order is PRECEDENCE, not preference: when a tenant has connected more than one, the
 *  first wired here wins. Tavily leads because its free tier is the most generous and its
 *  response carries page content directly; Ollama sits right behind it as the BACKUP —
 *  same "one call, content included" shape, backed by Ollama's own web index rather than
 *  a resold one, for a tenant who would rather stay inside one vendor relationship. */
export const CREDENTIALED_WEB_SEARCH_VENDOR_IDS = ['tavily', 'ollama', 'exa', 'linkup'] as const;

/** Vendor ids that need NO account at all. Never looked up in `integration_credentials`
 *  — there is nothing to store — so these ids are deliberately NOT integration
 *  providers, and adding one here must not add a connectable integration. `searxng` is
 *  keyless in this sense too: it is addressed by an operator-set URL, not a credential. */
export const KEYLESS_WEB_SEARCH_VENDOR_IDS = ['searxng', 'wikipedia'] as const;

export type WebSearchVendorId =
  | (typeof CREDENTIALED_WEB_SEARCH_VENDOR_IDS)[number]
  | (typeof KEYLESS_WEB_SEARCH_VENDOR_IDS)[number];

/** How a vendor is addressed and authenticated for ONE query.
 *
 *  Two fields rather than a single `apiKey`, because the two are genuinely different
 *  facts: a metered vendor has a fixed endpoint and a secret, while a self-hosted one
 *  has no secret and an endpoint only the operator knows. Collapsing them into one
 *  string would mean SearXNG's base URL travelling in a field called `apiKey`, through
 *  code that reasonably assumes that field is a secret. */
export interface WebSearchAuth {
  /** Null for every vendor that needs no credential. */
  apiKey: string | null;
  /** Operator-configured origin, for a self-hosted vendor only. */
  baseUrl?: string | null;
}

/** Results returned to the model per query. Enough to choose a source from, few enough
 *  that the tool result stays a handful of hundred tokens. */
export const MAX_SEARCH_RESULTS = 8;

/** The port. One vendor = one object; the surface only ever sees this shape. */
export interface WebSearchVendor {
  readonly id: WebSearchVendorId;
  /** Human label used in tenant-facing copy and error text. */
  readonly label: string;
  /** The vendor endpoint, recorded as the metered outbound fetch's URL. */
  readonly endpoint: string;
  /** How wide this vendor's index is — carried into the tool result so the model can
   *  describe its own evidence honestly instead of implying it swept the open web. */
  readonly coverage: 'web' | 'encyclopedic';
  /** Credit line the answer must carry when it uses this vendor's results. */
  readonly attribution: string;
  /** True when the adapter needs no credential at all. Keyless vendors are the floor
   *  every surface — including a logged-out guest — can always fall back to. */
  readonly keyless: boolean;
  /** Which key the credential blob carries, for the "how do I configure this" copy.
   *  Absent on a keyless vendor, which has no credential to configure. */
  readonly credentialField?: string;
  /** Run one query. Never throws — a vendor outage costs the agent one turn. A keyless
   *  vendor receives `{ apiKey: null }` and MUST ignore it. */
  search(query: string, auth: WebSearchAuth): Promise<WebSearchResult>;
}

/** Rows shaped for {@link WebSearchResult}, before they are attached to one. */
export type SearchRow = { title?: string; url?: string; snippet?: string };

/**
 * Turn one vendor row into a result row, applying the two rules every adapter owes:
 * a usable PUBLIC url (a result the agent could not legally fetch is noise at best and
 * an SSRF lead at worst), and snippets flattened out of whatever highlight markup the
 * vendor wraps matches in. Returns null for a row that must be dropped.
 *
 * Shared because it is the security-relevant half: four adapters each re-deciding what
 * "usable url" means is four chances to get it wrong once.
 */
export function toSearchRow(raw: { title?: unknown; url?: unknown; snippet?: unknown }): SearchRow | null {
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  if (!url || classifyWebEgress(url)) return null;
  const title = typeof raw.title === 'string' ? snippetToText(raw.title, 200) : undefined;
  const snippet = snippetToText(raw.snippet);
  return { url, ...(title ? { title } : {}), ...(snippet ? { snippet } : {}) };
}

/** Map a vendor's result array through {@link toSearchRow}, dropping unusable rows and
 *  capping the count. The one loop every `parse*Results` shares. */
export function toSearchRows(
  rows: unknown,
  pick: (row: Record<string, unknown>) => { title?: unknown; url?: unknown; snippet?: unknown },
): SearchRow[] {
  const list = Array.isArray(rows) ? rows : [];
  const out: SearchRow[] = [];
  for (const row of list) {
    if (out.length >= MAX_SEARCH_RESULTS) break;
    if (!row || typeof row !== 'object') continue;
    const mapped = toSearchRow(pick(row as Record<string, unknown>));
    if (mapped) out.push(mapped);
  }
  return out;
}

/** One bounded, timed request to a KEYED vendor's REST endpoint, decoded as JSON.
 *
 *  The transport itself is {@link fetchVendorJson} — shared with the geocoding adapters,
 *  so there is one outbound JSON path in the app rather than one per capability. What
 *  stays here is the only thing specific to search: the status hint. A 401/403 is the
 *  case that actually matters operationally — the tenant's stored key is wrong or
 *  expired, and the agent should stop retrying the tool rather than burn steps on it. */
export function searchVendorRequest(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
): Promise<JsonFetchResult> {
  return fetchVendorJson(url, {
    label: 'search vendor',
    headers,
    ...(body === undefined ? {} : { body }),
    statusHint: (status) => (status === 401 || status === 403
      ? ' — the configured search API key was rejected'
      : status === 429 ? ' — the search vendor rate-limited this key' : ''),
  });
}

/** Flatten a vendor snippet to one line of prose. Most engines return the snippet with
 *  highlight markup around the matched terms — reuse the capability's own HTML→text
 *  reduction rather than a second, weaker tag-stripper. */
export function snippetToText(raw: unknown, maxChars = 400): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  const flat = htmlToText(raw).replace(/\s+/g, ' ').trim();
  return flat ? flat.slice(0, maxChars) : undefined;
}

/** Tavily: `{ results: [{ title, url, content }] }`. */
export function parseTavilyResults(json: unknown): SearchRow[] {
  return toSearchRows((json as { results?: unknown } | null)?.results,
    (row) => ({ title: row.title, url: row.url, snippet: row.content }));
}

/** Exa: `{ results: [{ title, url, text }] }`. `text` is present only when the request
 *  asked for contents, which this adapter does. */
export function parseExaResults(json: unknown): SearchRow[] {
  return toSearchRows((json as { results?: unknown } | null)?.results,
    (row) => ({ title: row.title, url: row.url, snippet: row.text ?? row.summary }));
}

/** Linkup: `{ results: [{ type, name, url, content }] }` — note `name`, not `title`.
 *  Non-text rows (images) carry no readable snippet and are left to the url/snippet
 *  rules to keep or drop on their own merits. */
export function parseLinkupResults(json: unknown): SearchRow[] {
  return toSearchRows((json as { results?: unknown } | null)?.results,
    (row) => ({ title: row.name ?? row.title, url: row.url, snippet: row.content }));
}

/** SearXNG: `{ results: [{ title, url, content }] }` (the JSON format its `search` endpoint returns when
 *  the instance enables `formats: [json]`) — the identical row shape Tavily returns, so one parser. */
export const parseSearxngResults = parseTavilyResults;
