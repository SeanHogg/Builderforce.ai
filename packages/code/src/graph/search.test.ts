import { describe, expect, it } from 'vitest';
import { RepoGraph, RepoGraphBuilder } from './repoGraph.js';
import { searchRepoSymbols } from './search.js';
import { queryTerms } from './terms.js';

const build = (files: Record<string, string>): RepoGraph => {
  const b = new RepoGraphBuilder();
  for (const [path, content] of Object.entries(files)) b.addFile(path, content);
  return RepoGraph.fromJSON(JSON.parse(JSON.stringify(b.build())));
};

const FILES: Record<string, string> = {
  'src/billing/invoice.ts': 'export function createInvoice() {\n  return 1;\n}\nexport function voidInvoice() {\n  return 2;\n}\n',
  'src/billing/tax.ts': 'export function computeTax() {\n  return 3;\n}\n',
  'src/auth/session.ts': 'export function resolveMembership() {\n  return 4;\n}\n',
};

describe('queryTerms', () => {
  it('keeps the parts and the whole of a compound and drops stopwords and one-letter terms', () => {
    const t = queryTerms('where is resolveMembership');
    expect(t).toEqual(expect.arrayContaining(['resolve', 'membership', 'resolvemembership']));
    expect(t).not.toContain('where');
    expect(t).not.toContain('is');
  });

  it('has no duplicates', () => {
    const t = queryTerms('invoice invoice Invoice');
    expect(new Set(t).size).toBe(t.length);
  });

  it('is empty for a query of stopwords only', () => {
    expect(queryTerms('where is the')).toEqual([]);
  });
});

describe('searchRepoSymbols over the lexical engine', () => {
  it('finds a definition by one part of its compound name', () => {
    const hits = searchRepoSymbols(build(FILES), 'membership', { limit: 5 });
    expect(hits[0]).toMatchObject({ path: 'src/auth/session.ts', symbol: 'resolveMembership' });
  });

  it('ranks a name match above a path-only match', () => {
    const hits = searchRepoSymbols(build(FILES), 'tax', { limit: 5 });
    expect(hits[0]).toMatchObject({ symbol: 'computeTax' });
  });

  it('matches a definition by its path when the name does not say it', () => {
    const hits = searchRepoSymbols(build(FILES), 'billing', { limit: 10 });
    expect(hits.map((h) => h.symbol).sort()).toEqual(['computeTax', 'createInvoice', 'voidInvoice']);
  });

  it('honours the scope and the limit', () => {
    expect(searchRepoSymbols(build(FILES), 'invoice', { limit: 5, scope: 'src/auth' })).toEqual([]);
    expect(searchRepoSymbols(build(FILES), 'billing', { limit: 1 }).length).toBe(1);
  });

  it('returns nothing for stopwords only or for no match', () => {
    expect(searchRepoSymbols(build(FILES), 'where is the', { limit: 5 })).toEqual([]);
    expect(searchRepoSymbols(build(FILES), 'zzzunmatched', { limit: 5 })).toEqual([]);
  });

  it('regression: the same query spelled snake_case, camelCase or spaced reaches the same definition', () => {
    const spellings = ['resolveMembership', 'resolve_membership', 'resolve membership'];
    for (const q of spellings) {
      expect(searchRepoSymbols(build(FILES), q, { limit: 1 })[0]).toMatchObject({ symbol: 'resolveMembership' });
    }
  });
});
