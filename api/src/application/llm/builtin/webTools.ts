import { webTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * web built-in tools — the `web` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { fetchWebDocumentCached } from '../../web/webFetch';
import { geocodeBatch, MAX_BATCH } from '../../web/geocode';
import { normalizeSearchQuery } from '../../runtime/cloudWeb';
import { buildInternetSearch } from '../../webSearch/factory';
import { searchOwnedThenDiscover } from '../../webSearch/demandSearch';
import { B, num, obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';

export const WEB_TOOLS: BuiltinTool[] = [
  // ---- Web (server-side fetch) — read an external URL behind the SSRF guard and return its
  //       readable text. No DB; delegates to fetchWebDocumentCached (assertSafeUrl + HTML→text
  //       + size cap, behind the read-through cache — a research turn re-reads the same
  //       source across steps). The browser Brain can't fetch cross-origin URLs (CORS), so
  //       the gateway does it here. ----
  { ...definitions['web.fetch'], run: (ctx, a) => fetchWebDocumentCached(ctx.env, str(a.url)) },
  {
    ...definitions['web.open_page'],
    run: async (ctx, a) => {
      const url = str(a.url); const indexed = await buildInternetSearch(ctx.db).search.open(ctx.tenantId, url);
      return indexed ?? fetchWebDocumentCached(ctx.env, url);
    },
  },
  {
    ...definitions['web.research_status'],
    run: async (ctx, a) => {
      const request = await buildInternetSearch(ctx.db).search.getResearch(ctx.tenantId, str(a.request_id));
      if (!request) return { ok: false, error: 'Research request not found.' };
      return { ok: true, request };
    },
  },

  // ---- Web search — the ENTRY POINT to research. `web.fetch` can only read a URL the
  //       model was already given; without search, "research X and collect the data"
  //       has no first step and the turn degrades to recalling X from weights.
  //       The backing is resolved by precedence (tenant BYO key → operator key → keyless
  //       encyclopedic vendor), so this ALWAYS runs — including on a workspace with
  //       nothing configured, which is the case that used to refuse. `coverage` in the
  //       result tells the model which kind of index answered, so it can be honest about
  //       its evidence and mention that connecting a key widens it. Execution (cache,
  //       per-query metering, failed-query invalidation) is the shared `searchWeb`. ----
  {
    ...definitions['web.search'],
    run: async (ctx, a) => {
      const query = normalizeSearchQuery(str(a.query));
      if (!query) return { ok: false, error: 'A search query is required.' };
      if (!ctx.env) return { ok: false, error: 'Web search is unavailable on this surface.' };
      return searchOwnedThenDiscover({ db: ctx.db, env: ctx.env, tenantId: ctx.tenantId, executionCtx: ctx.executionCtx, request: {
        query, limit: a.max_results != null ? num(a.max_results) : 10,
        freshness: a.freshness != null ? str(a.freshness) : undefined,
        language: a.language != null ? str(a.language) : undefined,
        domains: Array.isArray(a.domains) ? a.domains.map((value) => str(value)).filter(Boolean) : undefined,
      } });
    },
  },

  // ---- Geocoding — names to coordinates. The join between a researched dataset (which
  //       holds place NAMES) and a map (which needs NUMBERS); without it those two can
  //       both exist on a canvas and never connect. Keyless, cached hard, and resolved
  //       bulk-first so a whole dataset lands in one call — see application/web/geocode.ts.
  //       The description below states the RESUME contract explicitly, because the caller
  //       is a model deciding whether to try again, and a partial result it reads as
  //       terminal is exactly how a 200-row dataset ends up half-plotted. ----
  {
    ...definitions['geo.geocode'],
    description: `Convert place names (cities, counties, districts, schools, addresses, regions) into latitude/longitude coordinates plus a bounding box. Use this to turn a dataset of place names into something a Map object can plot: pass the name column values, then write the returned lat/lng back onto the dataset rows. Pass the WHOLE list (up to ${MAX_BATCH}) in one call — do not pre-chunk it. Set outline:true for ONE enclosing region (e.g. "Michigan") to also get a simplified boundary polygon for the map background. Returns { results: [{ query, ok, lat, lng, displayName, boundingBox, kind }], resolved, unresolved, pending, truncated, attribution }. If "pending" is greater than 0, some names ran out of time budget rather than failing: call this tool AGAIN with the same list — everything already resolved is cached and returns instantly, so each call gets further. "unresolved" rows are different: those are names the geocoder does not recognise, and re-calling will not change them — re-spell them or add context instead.`,
    parameters: obj({
      queries: { type: 'array', items: S, description: `Place names to resolve, at most ${MAX_BATCH} per call. Pass them all at once.` },
      context: { ...S, description: 'Region appended to every term to disambiguate, e.g. "Michigan, USA".' },
      countryCodes: { ...S, description: 'ISO-3166 alpha-2 filter, e.g. "us".' },
      outline: { ...B, description: 'Also return a simplified boundary polygon. Use for a single enclosing region, not for every point.' },
    }, ['queries']),
    run: async (ctx, a) => {
      const queries = Array.isArray(a.queries) ? a.queries.map((value) => str(value)).filter(Boolean) : [];
      if (!queries.length) return { ok: false, error: 'At least one place name is required.' };
      return geocodeBatch(ctx.env, queries, {
        ...(str(a.context).trim() ? { context: str(a.context).trim() } : {}),
        ...(str(a.countryCodes).trim() ? { countryCodes: str(a.countryCodes).trim().toLowerCase() } : {}),
        ...(a.outline === true ? { outline: true } : {}),
      });
    },
  },
];
