import { stripMimeParameters } from '@builderforce/asset-limits';
import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Cloud (Worker/DO) `web` capability — the Worker-safe backing for the shared
 * `@builderforce/agent-tools` `web_fetch` tool. Same tool contract as every other
 * surface (Dependency Inversion); only the backing differs. On Cloudflare the fetch
 * is the platform `fetch`, so there is no HTTP client to configure — what this module
 * genuinely owns is the SAFETY envelope around it:
 *
 *   1. **Egress policy** ({@link classifyWebEgress}) — an agent-supplied URL is
 *      untrusted input. A Worker's `fetch` can reach the internal network of whatever
 *      it is peered with, and `http://169.254.169.254/` is the classic cloud
 *      credential-metadata endpoint, so a prompt-injected page could otherwise turn
 *      the agent into a confused deputy (SSRF). Only `http(s)` to a non-private,
 *      non-loopback, non-link-local host is allowed. Pure → unit-testable.
 *   2. **Bounded read** — the body is streamed and cut at {@link MAX_FETCH_BYTES} so a
 *      multi-hundred-MB download can neither exhaust the isolate nor blow the model's
 *      context, and the whole call carries an `AbortSignal.timeout` so a hung origin
 *      cannot stall an alarm tick into the orphan reaper.
 *   3. **HTML → text** ({@link htmlToText}) — the model wants prose, not markup; raw
 *      HTML is mostly tokens it pays for and cannot use.
 *
 * Fetches are served through the canonical read-through cache (`getOrSetCached`, L1
 * Map + L2 KV) keyed by the normalized URL, so the very common "agent re-reads the
 * same doc page across steps / across ticks" costs one real egress. A FAILED fetch is
 * invalidated immediately after (a transient 502 must not be pinned for the TTL).
 *
 * `search` is the second half, and it is ALWAYS present — but its BACKING varies. A
 * tenant BYO key (Tavily/Ollama/Exa/Linkup) buys a general web index, an operator's own
 * SearXNG instance gives one to everybody with no vendor account at all, and beneath both
 * sits a keyless encyclopedic vendor so a fresh workspace (or a logged-out visitor) can
 * still research something. Precedence lives in one place
 * (`webSearchCredential.resolveWebSearchBacking`); the vendor itself is behind a port
 * (`webSearchVendors.ts`); and {@link searchWeb} is the ONE cached, metered VENDOR
 * execution path, called directly by the tenant-less surfaces (the logged-out guest
 * canvas, a workflow preview with no tenant) and indirectly, as the discovery step, by
 * every tenant-scoped surface's `searchOwnedThenDiscover` (cloud agent, workflow node,
 * Brain MCP tool) — see that module for why those three capture into an owned index
 * instead of calling this directly.
 */

import type { WebFetchResult, WebSearchResult } from '@builderforce/agent-tools';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { enforceOutboundFetchCap, recordOutboundFetch } from '../web/outboundFetchLedger';
import type { WebSearchAuth, WebSearchVendor } from './webSearchVendors';
import { classifyWebEgress } from './cloudWebEgress';
import { fetchFollowingRedirects, htmlToText, readCapped } from '../web/webFetch';
import { errorMessageOf } from '../../domain/shared/errors';

/** Hard ceiling on bytes read off one response. Beyond this the content is truncated
 *  (and flagged) rather than the fetch failing — a truncated doc is still useful. */
export const MAX_FETCH_BYTES = 512 * 1024;
/** Characters of extracted text handed to the model (a full page of prose is ~10k). */
export const MAX_TEXT_CHARS = 60_000;
/** Whole-call deadline. Well under a DO alarm tick's budget so a hung origin can never
 *  be mistaken for a silent (crashed) run by the orphan reaper. */
export const FETCH_TIMEOUT_MS = 15_000;

const CACHE_KV_TTL_SECONDS = 600;
const CACHE_L1_TTL_MS = 60_000;
/** Concurrent identical searches share one vendor call, which is billed and metered: its timeout, plus
 *  the allowance check before it and the usage row after it. */
const SEARCH_WAIT_MS = 2 * FETCH_TIMEOUT_MS;

// The egress policy (a pure rule set) lives in `cloudWebEgress.ts`; callers keep importing it from here.
export { classifyWebEgress };

// HTML → text and the capped body reader live ONCE in `web/webFetch` (the owner of the
// guarded fetch pipeline); this surface re-exports `htmlToText` for its existing callers.
export { htmlToText };

/** True for a content type this surface can turn into text for the model. Anything
 *  else (image/pdf/zip/binary) is refused with its type named, so the agent stops
 *  retrying instead of being handed megabytes of mojibake. */
function isTextualContentType(contentType: string): boolean {
  const t = contentType.toLowerCase();
  return (
    t.startsWith('text/') ||
    t.includes('json') ||
    t.includes('xml') ||
    t.includes('javascript') ||
    t.includes('x-yaml') ||
    t.includes('yaml') ||
    t === ''
  );
}

/** One real (uncached) fetch, fully bounded. Never throws — every failure comes back
 *  as `{ ok: false, error }` so a bad URL costs the agent one turn, not the run.
 *
 *  Goes through the SAME guarded pipeline as the Brain's `web.fetch` tool
 *  ({@link fetchFollowingRedirects}): redirects are followed manually and EVERY hop is
 *  re-validated through the SSRF guard BEFORE it is requested, with the DNS-rebinding
 *  recheck wrapped around each request — so an open redirector on a public host is
 *  refused before the internal address is ever contacted, not merely noticed afterwards. */
async function fetchUncached(url: string): Promise<WebFetchResult> {
  try {
    const { res, finalUrl } = await fetchFollowingRedirects(url, AbortSignal.timeout(FETCH_TIMEOUT_MS), {
      // Identify the agent honestly.
      userAgent: 'BuilderforceAgent/1.0 (+https://builderforce.ai)',
    });
    // Defence in depth with the agent-facing wording: the final URL must still pass the
    // egress policy (a no-op when the per-hop guard passed, since both use one classifier).
    const landedBlocked = classifyWebEgress(finalUrl);
    if (landedBlocked) return { ok: false, url: finalUrl, error: `redirected to a blocked address: ${landedBlocked}` };

    const contentType = stripMimeParameters(res.headers.get('content-type') ?? '');
    if (!isTextualContentType(contentType)) {
      return { ok: false, url: finalUrl, status: res.status, contentType, error: `content type '${contentType}' is not readable as text` };
    }
    const { text, truncated: bytesTruncated } = await readCapped(res, MAX_FETCH_BYTES);
    const isHtml = contentType.includes('html') || /^\s*<(!doctype|html)\b/i.test(text);
    const extracted = isHtml ? htmlToText(text) : text.trim();
    const content = extracted.slice(0, MAX_TEXT_CHARS);
    return {
      ok: res.ok,
      url: finalUrl,
      status: res.status,
      contentType,
      content,
      truncated: bytesTruncated || extracted.length > MAX_TEXT_CHARS,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` }),
    };
  } catch (e) {
    const msg = errorMessageOf(e);
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { ok: false, url, error: timedOut ? `timed out after ${FETCH_TIMEOUT_MS}ms` : `fetch failed: ${msg}` };
  }
}

/** The never-throwing shape every JSON vendor call returns. `status` is present only
 *  when a response actually arrived, so a caller can distinguish "the vendor said no"
 *  from "we never reached it". */
export type JsonFetchResult =
  | { ok: true; json: unknown }
  | { ok: false; error: string; status?: number };

/**
 * One bounded, timed GET against a third-party JSON API — THE outbound HTTP path for
 * every vendor adapter in the app (search engines, geocoders).
 *
 * It lives here beside {@link readCapped} and {@link FETCH_TIMEOUT_MS} because those are
 * the two guarantees it exists to enforce, and because a second adapter that rolls its
 * own `fetch` inevitably rolls a weaker one — an unbounded body read, a missing timeout,
 * or a User-Agent that does not identify us to a courtesy-limited public API. Callers
 * supply only what genuinely varies: the label the error speaks in, extra headers, and
 * any status-specific hint worth telling the model.
 *
 * Never throws: a vendor outage costs the caller one turn, not the run.
 */
export async function fetchVendorJson(url: string, opts: {
  /** What the error text calls this dependency, e.g. `search vendor`, `geocoder`. */
  label: string;
  headers?: Record<string, string>;
  /** JSON request body. Supplying one makes the call a POST and sets the content type —
   *  most modern search APIs (Tavily, Exa, Linkup) are POST-with-a-body, while the
   *  keyless ones are plain GETs, and the difference must not fork the transport. */
  body?: unknown;
  /** Extra clause appended to an HTTP-error message, e.g. "this key was rejected". */
  statusHint?: (status: number) => string;
} ): Promise<JsonFetchResult> {
  const { label, headers, body, statusHint } = opts;
  try {
    const res = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'BuilderforceAgent/1.0 (+https://builderforce.ai)',
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    // Read the body under the same byte cap as a page fetch: a vendor is trusted to be
    // well-behaved, but "trusted" is not a size guarantee.
    const { text } = await readCapped(res, MAX_FETCH_BYTES);
    if (!res.ok) {
      return { ok: false, status: res.status, error: `${label} returned HTTP ${res.status}${statusHint?.(res.status) ?? ''}` };
    }
    try {
      return { ok: true, json: JSON.parse(text) as unknown };
    } catch {
      return { ok: false, error: `${label} returned a non-JSON response` };
    }
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    const msg = errorMessageOf(e);
    return { ok: false, error: timedOut ? `${label} timed out after ${FETCH_TIMEOUT_MS}ms` : `${label} request failed: ${msg}` };
  }
}

/** Everything the `search` half needs: which vendor adapter to call, how it is addressed
 *  and authenticated, and — when a tenant is in scope — who to meter the query against.
 *  Assembled from {@link resolveWebSearchBacking}. */
interface CloudWebSearchBacking {
  vendor: WebSearchVendor;
  auth: WebSearchAuth;
  /** Consumption metering. Search bills per QUERY, so a real (uncached) query is one
   *  outbound fetch on the tenant's meter — same unit, same ledger as the Brain's
   *  `/fetch-url` proxy. Omitted where no tenant DB is in scope: the logged-out guest
   *  surface (metered by its own daily call cap instead) and tests. */
  meter?: { db: Db; tenantId: number };
}

/** Collapse a query to its cache identity: search engines are whitespace- and
 *  case-insensitive, so `React Hooks ` and `react hooks` are one paid query, not two.
 *  Pure → unit-testable. */
export function normalizeSearchQuery(raw: string): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Run ONE vendor web search against a resolved backing — cached, metered, never throwing.
 *
 * This is the single VENDOR execution path — the read-through cache, the TTL discipline
 * and the outbound-fetch ledger write live here exactly once, so no caller re-implements
 * (or drifts from) that policy. Two shapes of caller sit on top of it:
 *
 *  • the logged-out guest canvas, and a tenant-less workflow preview run, call it
 *    DIRECTLY — there is no tenant to own an index against, so a vendor's own web index
 *    (or the keyless encyclopedic floor) is the only research a request with no tenant
 *    in scope can ever get;
 *  • every TENANT-scoped surface — the cloud agent's `web_search` tool (durable +
 *    container), the workflow `web-search` node, and the Brain's `web.search` MCP tool —
 *    goes through {@link searchOwnedThenDiscover} in `application/webSearch/demandSearch.ts`
 *    instead, which checks the tenant's OWNED crawled index first and calls this function
 *    only to discover seed URLs on a miss, then crawls and indexes what it finds. That is
 *    what makes autonomous agent research build the owned index instead of discarding
 *    every result it ever fetches.
 */
export async function searchWeb(env: Env, backing: CloudWebSearchBacking, rawQuery: string): Promise<WebSearchResult> {
  const { vendor, auth, meter } = backing;
  const query = (rawQuery ?? '').trim();
  if (!query) return { ok: false, query, error: 'query is required' };

  // Cache on the NORMALIZED query but search on what the caller actually typed — the
  // same read-through cache (L1 Map + L2 KV) and the same TTLs as web_fetch, for the
  // same reason: a multi-step run re-asks the same question across ticks, and on a
  // keyed vendor each repeat is also real vendor spend. The key carries the VENDOR, so
  // a tenant with a BYO key never reads a keyless answer out of the shared cache.
  const key = `web-search:${vendor.id}:${normalizeSearchQuery(query)}`;
  const result = await getOrSetCached<WebSearchResult>(env, key, async () => {
    // Metering lives INSIDE the loader so a cache hit is neither charged nor gated —
    // only a query that actually hits the wire is metered.
    if (meter) {
      const cap = await enforceOutboundFetchCap(meter.db, meter.tenantId, env);
      if (!cap.allowed) {
        return {
          ok: false,
          query,
          error: `monthly outbound-fetch allowance exhausted (${cap.used}/${cap.limit} on the ${cap.effectivePlan} plan) — web search is paused until it resets`,
        };
      }
    }
    const r = await vendor.search(query, auth);
    if (r.ok && meter) {
      await recordOutboundFetch(meter.db, meter.tenantId, vendor.endpoint)
        .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudWeb.ts", operation: "searchWeb", context: { logMessage: '[cloud-web] search usage ledger write failed', details: { tenantId: meter.tenantId, vendor: vendor.id, error } } }));
    }
    return r;
  }, {
    kvTtlSeconds: CACHE_KV_TTL_SECONDS,
    l1TtlMs: CACHE_L1_TTL_MS,
    waitMs: SEARCH_WAIT_MS,
  });
  // A vendor blip (or a cap that resets) must be retryable on the next step, never
  // pinned for the TTL — same rule as a failed fetch.
  if (!result.ok) await invalidateCached(env, key)
    .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudWeb.ts", operation: "searchWeb", context: { logMessage: '[cloud-web] failed-search cache invalidation failed', details: { vendor: vendor.id, key, error } } }));
  return result;
}

/** The cached `fetch` half of every surface's `web` capability. Exported standalone
 *  (rather than bundled with `search` behind one `buildCloudWebCapability`, which this
 *  replaced) because the two halves now have genuinely different callers: `search` goes
 *  through the tenant-scoped, owned-index-first {@link searchOwnedThenDiscover} in
 *  `application/webSearch/demandSearch.ts`, which has no use for a fetch fetcher, while
 *  `fetch` stays this simple SSRF-guarded cache for every surface, tenant-scoped or not. */
export async function fetchCached(env: Env, rawUrl: string): Promise<WebFetchResult> {
  const url = (rawUrl ?? '').trim();
  const blocked = classifyWebEgress(url);
  if (blocked) return { ok: false, url, error: blocked };

  const key = `web-fetch:${url}`;
  const result = await getOrSetCached<WebFetchResult>(env, key, () => fetchUncached(url), {
    kvTtlSeconds: CACHE_KV_TTL_SECONDS,
    l1TtlMs: CACHE_L1_TTL_MS,
  });
  // Never pin a failure for the TTL — a transient 502/timeout must be retryable on
  // the agent's very next step.
  if (!result.ok) await invalidateCached(env, key)
    .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudWeb.ts", operation: "fetchCached", context: { logMessage: '[cloud-web] failed-fetch cache invalidation failed', details: { key, error } } }));
  return result;
}
