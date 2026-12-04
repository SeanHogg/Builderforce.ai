import { describe, expect, it } from 'vitest';
import { libraryFiltersToQuery, libraryHref, readLibraryFilters } from './briefLibraryParams';

describe('briefLibraryParams', () => {
  it('reads q and a valid category from the URL', () => {
    expect(readLibraryFilters(new URLSearchParams('q=wasm&category=local-inference'))).toEqual({
      q: 'wasm',
      category: 'local-inference',
    });
  });

  it('drops an unknown category instead of trusting it', () => {
    expect(readLibraryFilters(new URLSearchParams('category=nonsense')).category).toBe('');
  });

  it('round-trips filters through the query string', () => {
    const filters = { q: 'agent memory', category: 'ai-memory' as const };
    expect(readLibraryFilters(new URLSearchParams(libraryFiltersToQuery(filters)))).toEqual(filters);
  });

  it('omits empty filters and returns the bare path', () => {
    expect(libraryHref('/blog/brief/library', { q: '  ', category: '' })).toBe('/blog/brief/library');
    expect(libraryHref('/blog/brief/library', { q: 'x', category: '' })).toBe('/blog/brief/library?q=x');
  });
});
