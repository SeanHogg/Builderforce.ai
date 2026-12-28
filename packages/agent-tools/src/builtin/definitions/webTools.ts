import { named } from './named.js';
import { N, obj, S } from '../builtinToolSchema.js';

export const webTools = named({
  'web.fetch': {
    description: 'Read an external URL, file, or website (e.g. a GitHub file like https://github.com/owner/repo/blob/main/ROADMAP.md, a docs page, or an article). The platform fetches it server-side and returns its text content (HTML is stripped to readable text; GitHub/GitLab "blob" links are resolved to the raw file automatically). Use this whenever the user pastes a link and asks you to read, summarize, or work from it — do NOT claim you cannot access external URLs. Returns { url, title, text, truncated }.',
    parameters: obj({ url: { ...S, description: 'Absolute http(s) URL to fetch.' } }, ['url']),
    mutates: false,
  },
  'web.open_page': {
    description: 'Open the full cleaned content of a web-search result. Reads the owned crawled corpus first, preserving its publication/crawl metadata and citation URL; if the page is not indexed yet, safely fetches the public URL with redirect, SSRF, timeout, and size controls.',
    parameters: obj({ url: { ...S, description: 'Absolute result URL to open.' } }, ['url']),
    mutates: false,
  },
  'web.research_status': {
    description: 'Check a demand-driven web research request returned by web.search. Returns discovering/crawling/completed/failed plus the number of indexed results. When completed, repeat web.search to retrieve the owned-index result.',
    parameters: obj({ request_id: S }, ['request_id']),
    mutates: false,
  },
  'web.search': {
    description: 'Search the owned web index and return ranked, citation-ready results. On an index miss, automatically create a durable research request, discover public seed URLs, and start the robots-respecting crawler; the response includes `research_request` for web.research_status and also returns discovery results immediately. Use web.open_page for full cleaned content. Repeat the search after completion to read the newly owned index result. Do not answer research requests from model memory.',
    parameters: obj({ query: { ...S, description: 'What to search for, phrased as a search engine query.' }, max_results: N, freshness: S, language: S, domains: { type: 'array', items: S } }, ['query']),
    mutates: false,
  },
  'geo.geocode': {
    mutates: false,
  },
});
