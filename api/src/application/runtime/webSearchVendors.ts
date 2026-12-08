/**
 * Web-search VENDOR adapters — the missing half of the cloud `web` capability. `web_fetch` reads a URL the
 * agent already has; discovering that URL needs a search engine, so the contract (`webSearchCore.ts`) is a
 * PORT with an id-keyed registry rather than a hard-wired vendor — adding Tavily/Exa/SerpAPI later is one
 * adapter object plus one enum value, with no change to `cloudWeb.ts` or the engine.
 *
 * Vendors come in THREE kinds, and the ladder between them is the whole reason research
 * works on a workspace with nothing configured:
 *
 *  • **Credentialed** ({@link CREDENTIALED_WEB_SEARCH_VENDOR_IDS}) — Tavily, Ollama, Exa,
 *    Linkup. A general web index with page CONTENT in the response, metered per query,
 *    key stored per tenant in `integration_credentials` (see `webSearchCredential.ts`).
 *    Widest coverage; each has a standing free tier a tenant can self-serve.
 *  • **Self-hosted** ({@link searxngSearchVendor}) — a SearXNG instance the OPERATOR
 *    runs. Real open-web coverage with no vendor account and no per-query meter, which
 *    is the right default for a self-hosted product. Addressed by URL, not by key.
 *  • **Keyless** ({@link KEYLESS_WEB_SEARCH_VENDOR_IDS}) — no account, no meter, no
 *    infrastructure, a licence that only asks for attribution. Narrower (encyclopedic,
 *    not the open web), but REAL, citable, fetchable evidence rather than model recall.
 *
 * The keyless floor exists because search used to self-gate to nothing: a logged-out
 * visitor or a fresh free workspace asked "research X and plot it" and the pipeline
 * stopped at step one with an actionable-but-useless refusal. A tenant key or an
 * operator's SearXNG still WINS — the keyless vendor is a floor, not a ceiling.
 *
 * Every adapter MUST go through {@link searchVendorRequest} rather than calling `fetch`
 * itself, so the safety posture `cloudWeb.ts` establishes for `web_fetch` — whole-call
 * `AbortSignal.timeout`, bounded body read, honest User-Agent, never-throw error
 * shaping — is shared, not re-implemented (weaker) per vendor. Result URLs are untrusted and
 * go through the egress policy in `toSearchRow`. (The SearXNG BASE URL is exempt by design.)
 */

import type { WebSearchResult } from '@builderforce/agent-tools';
import { fetchVendorJson } from './cloudWeb';
import { MEDIAWIKI_API_ENDPOINT, mediaWikiQuery } from '../web/mediaWiki';
import {
  MAX_SEARCH_RESULTS,
  parseExaResults,
  parseLinkupResults,
  parseSearxngResults,
  parseTavilyResults,
  searchVendorRequest,
  toSearchRows,
  type SearchRow,
  type WebSearchVendor,
  type WebSearchVendorId,
} from './webSearchCore';

// The port and its shared helpers live in `webSearchCore.ts`; callers keep importing them from here.
export {
  CREDENTIALED_WEB_SEARCH_VENDOR_IDS,
  KEYLESS_WEB_SEARCH_VENDOR_IDS,
  MAX_SEARCH_RESULTS,
  parseExaResults,
  parseLinkupResults,
  parseSearxngResults,
  parseTavilyResults,
  searchVendorRequest,
  snippetToText,
  toSearchRow,
  type WebSearchAuth,
  type WebSearchVendor,
} from './webSearchCore';

/** Build a keyed vendor. The three commercial adapters differ only in endpoint, auth
 *  header, request body and result shape — everything else (the missing-key refusal,
 *  the shared transport, the result envelope) is identical, so it is written once. */
function keyedWebVendor(spec: {
  id: WebSearchVendorId;
  label: string;
  endpoint: string;
  attribution: string;
  authHeader: (apiKey: string) => Record<string, string>;
  body: (query: string) => unknown;
  parse: (json: unknown) => SearchRow[];
}): WebSearchVendor {
  return {
    id: spec.id,
    label: spec.label,
    endpoint: spec.endpoint,
    coverage: 'web',
    attribution: spec.attribution,
    keyless: false,
    credentialField: 'apiKey',
    async search(query, auth): Promise<WebSearchResult> {
      if (!auth.apiKey) return { ok: false, query, error: `${spec.label} requires an API key.` };
      const res = await searchVendorRequest(spec.endpoint, spec.authHeader(auth.apiKey), spec.body(query));
      if (!res.ok) return { ok: false, query, error: res.error };
      return { ok: true, query, results: spec.parse(res.json), coverage: 'web', attribution: spec.attribution };
    },
  };
}

/**
 * Tavily — the default keyed vendor.
 *
 * Built for agents rather than for browsers: one POST, a Bearer token, and a response
 * that already carries page CONTENT, so a search result is often usable without a
 * follow-up `web_fetch`. Its free tier (1,000 credits/month, no card) is the most
 * generous of the three, which is why it leads the precedence list.
 */
export const tavilySearchVendor = keyedWebVendor({
  id: 'tavily',
  label: 'Tavily',
  endpoint: 'https://api.tavily.com/search',
  attribution: 'Results from Tavily',
  authHeader: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  body: (query) => ({ query, max_results: MAX_SEARCH_RESULTS, search_depth: 'basic' }),
  parse: parseTavilyResults,
});

/**
 * Ollama — the BACKUP keyed vendor, tried right after Tavily.
 *
 * `POST /api/web_search` with a Bearer token returns `{ results: [{ title, url,
 * content }] }` — the identical row shape Tavily's search endpoint returns, so this
 * adapter reuses {@link parseTavilyResults} rather than a look-alike parser that would
 * only drift from it. Worth a second credentialed tier rather than folding into Tavily's
 * slot: it is a distinct index behind a distinct key, so a tenant with a Tavily outage —
 * or who simply already has an Ollama account for the models they run — has a real
 * fallback rather than falling all the way to Exa or the keyless floor.
 */
export const ollamaSearchVendor = keyedWebVendor({
  id: 'ollama',
  label: 'Ollama',
  endpoint: 'https://ollama.com/api/web_search',
  attribution: 'Results from Ollama',
  authHeader: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  body: (query) => ({ query, max_results: MAX_SEARCH_RESULTS }),
  parse: parseTavilyResults,
});

/**
 * Exa — neural/semantic search.
 *
 * Worth having alongside a keyword engine because it answers a different KIND of
 * question well ("papers arguing X", "companies like Y") where keyword matching does
 * poorly. `contents.text` is requested with a character cap so a result set stays a
 * tool result rather than a document dump.
 */
export const exaSearchVendor = keyedWebVendor({
  id: 'exa',
  label: 'Exa',
  endpoint: 'https://api.exa.ai/search',
  attribution: 'Results from Exa',
  authHeader: (apiKey) => ({ 'x-api-key': apiKey }),
  body: (query) => ({ query, numResults: MAX_SEARCH_RESULTS, contents: { text: { maxCharacters: 600 } } }),
  parse: parseExaResults,
});

/** Linkup — a European web index with a standing free tier. Same one-POST-one-token
 *  shape as Tavily; `outputType: 'searchResults'` asks for the raw rows rather than a
 *  synthesized answer, because synthesizing is the agent's job, not the index's. */
export const linkupSearchVendor = keyedWebVendor({
  id: 'linkup',
  label: 'Linkup',
  endpoint: 'https://api.linkup.so/v1/search',
  attribution: 'Results from Linkup',
  authHeader: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  body: (query) => ({ q: query, depth: 'standard', outputType: 'searchResults' }),
  parse: parseLinkupResults,
});

/**
 * SearXNG — the SELF-HOSTED open-web option, and the recommended one for a self-hosted
 * product: real open-web coverage with no vendor account, no per-query meter, and no
 * third party learning what a tenant researches.
 *
 * The operator points `SEARXNG_URL` at their own instance (the instance must enable
 * `formats: [json]`). Note what is deliberately NOT done here: the base URL does not go
 * through the egress policy. That policy exists to stop an UNTRUSTED url — one a
 * search index or a model handed us — reaching a private address. This url is operator
 * configuration, and a self-hosted SearXNG almost always IS on a private address
 * (`http://searxng:8080`), so applying the policy would block precisely the intended
 * deployment. The RESULTS it returns are untrusted and are filtered exactly as every
 * other vendor's are.
 */
export const searxngSearchVendor: WebSearchVendor = {
  id: 'searxng',
  label: 'SearXNG',
  endpoint: '(operator-configured)',
  coverage: 'web',
  attribution: 'Results from a self-hosted SearXNG instance',
  keyless: true,
  async search(query, auth): Promise<WebSearchResult> {
    const base = auth.baseUrl?.trim().replace(/\/+$/, '');
    if (!base) return { ok: false, query, error: 'SearXNG is not configured for this deployment.' };
    const params = new URLSearchParams({ q: query, format: 'json' });
    const res = await fetchVendorJson(`${base}/search?${params.toString()}`, {
      label: 'SearXNG',
      statusHint: (status) => (status === 403
        // The single most common SearXNG misconfiguration, and invisible otherwise.
        ? ' — the instance is refusing API requests; enable `formats: [json]` in its settings.yml'
        : ''),
    });
    if (!res.ok) return { ok: false, query, error: res.error };
    return { ok: true, query, results: parseSearxngResults(res.json), coverage: 'web', attribution: searxngSearchVendor.attribution };
  },
};

/** Article title → its canonical public URL. MediaWiki's search API returns titles,
 *  not links, and the model needs something `web_fetch` can actually read. */
export function wikipediaArticleUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

/**
 * Shape MediaWiki's `{ query: { search: [{ title, snippet }] } }` payload into the
 * shared rows. Pure → unit-testable. MediaWiki returns titles, not links — the url is
 * DERIVED, and still goes through the same egress check, because "we built this url
 * ourselves" is an assumption, and the one place an assumption like that is worth
 * re-checking is the one feeding `web_fetch`.
 */
export function parseWikipediaResults(json: unknown): SearchRow[] {
  return toSearchRows((json as { query?: { search?: unknown } } | null)?.query?.search, (row) => ({
    title: row.title,
    url: typeof row.title === 'string' && row.title.trim() ? wikipediaArticleUrl(row.title.trim()) : undefined,
    snippet: row.snippet,
  }));
}

/**
 * Wikipedia (MediaWiki search API) — the KEYLESS floor.
 *
 * Chosen because it is the only general-subject index that is simultaneously free of
 * an account, free of a per-query meter, and licence-clean to quote with attribution
 * (CC BY-SA). It is a full-text search over every article, not the "instant answer"
 * endpoints that return one paragraph — so "list the school districts in Michigan"
 * returns real articles the agent can then `web_fetch` and build a dataset from.
 *
 * Its coverage is honestly narrower than a web engine's, which is why the result carries
 * `coverage: 'encyclopedic'`: the answering surface tells the user what kind of index
 * backed the research, and that pointing the deployment at a SearXNG instance — or
 * connecting a key — widens it.
 */
export const wikipediaSearchVendor: WebSearchVendor = {
  id: 'wikipedia',
  label: 'Wikipedia',
  endpoint: MEDIAWIKI_API_ENDPOINT,
  coverage: 'encyclopedic',
  attribution: 'Results from Wikipedia, available under CC BY-SA 4.0',
  keyless: true,
  async search(query): Promise<WebSearchResult> {
    // The same MediaWiki client the keyless BULK GEOCODER uses — one client, two
    // adapters. See `web/mediaWiki.ts`.
    const res = await mediaWikiQuery({
      list: 'search', srsearch: query, srlimit: String(MAX_SEARCH_RESULTS), srprop: 'snippet',
    });
    if (!res.ok) return { ok: false, query, error: res.error };
    const results = parseWikipediaResults(res.json);
    return { ok: true, query, results, coverage: wikipediaSearchVendor.coverage, attribution: wikipediaSearchVendor.attribution };
  },
};

const VENDORS: Record<WebSearchVendorId, WebSearchVendor> = {
  tavily: tavilySearchVendor,
  ollama: ollamaSearchVendor,
  exa: exaSearchVendor,
  linkup: linkupSearchVendor,
  searxng: searxngSearchVendor,
  wikipedia: wikipediaSearchVendor,
};

/** Look up an adapter by id, or null when the id is not a wired vendor (e.g. a stored
 *  credential row for a provider this build does not know). */
export function webSearchVendor(id: string): WebSearchVendor | null {
  return (VENDORS as Record<string, WebSearchVendor | undefined>)[id] ?? null;
}
