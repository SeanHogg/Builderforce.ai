import { describe, expect, it } from 'vitest';
import * as core from './webSearchCore';
import * as vendors from './webSearchVendors';

describe('webSearchCore', () => {
  it('webSearchVendors re-exports the port helpers unchanged, so every caller keeps one import', () => {
    expect(vendors.toSearchRow).toBe(core.toSearchRow);
    expect(vendors.snippetToText).toBe(core.snippetToText);
    expect(vendors.searchVendorRequest).toBe(core.searchVendorRequest);
    expect(vendors.MAX_SEARCH_RESULTS).toBe(core.MAX_SEARCH_RESULTS);
    expect(vendors.CREDENTIALED_WEB_SEARCH_VENDOR_IDS).toBe(core.CREDENTIALED_WEB_SEARCH_VENDOR_IDS);
  });

  it('SearXNG and Tavily share one parser (identical row shape)', () => {
    expect(core.parseSearxngResults).toBe(core.parseTavilyResults);
    const rows = core.parseSearxngResults({ results: [{ title: 'T', url: 'https://example.com/a', content: 'body' }] });
    expect(rows).toEqual([{ url: 'https://example.com/a', title: 'T', snippet: 'body' }]);
  });

  it('drops rows pointing at a private address and caps the count', () => {
    const many = Array.from({ length: core.MAX_SEARCH_RESULTS + 4 }, (_, i) => ({ title: `t${i}`, url: `https://example.com/${i}`, content: 'x' }));
    expect(core.parseTavilyResults({ results: [{ title: 'p', url: 'http://127.0.0.1/admin', content: 'x' }, ...many] })).toHaveLength(core.MAX_SEARCH_RESULTS);
    expect(core.parseTavilyResults({ results: [{ title: 'p', url: 'http://127.0.0.1/admin', content: 'x' }] })).toEqual([]);
  });
});
