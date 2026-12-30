import { describe, expect, it } from 'vitest';
import { MAX_QUERY_TERMS, queryTerms } from './queryTerms.js';

describe('queryTerms', () => {
  it('drops stopwords and one-character tokens', () => {
    expect(queryTerms('What is the deploy window per tenant? A')).toEqual(['deploy', 'window', 'tenant']);
  });

  it('dedupes after folding plurals', () => {
    expect(queryTerms('invoice invoices INVOICE')).toEqual(['invoice']);
  });

  it('caps a pasted paragraph at MAX_QUERY_TERMS', () => {
    const words = Array.from({ length: 30 }, (_, i) => `word${i}`).join(' ');
    expect(queryTerms(words)).toHaveLength(MAX_QUERY_TERMS);
  });

  it('returns no terms for an all-stopword question', () => {
    expect(queryTerms('what is the')).toEqual([]);
  });

  it('regression: a recall question no longer turns its stopwords into ILIKE matchers (MEM-G001)', () => {
    const terms = queryTerms('what is the status of ticket 742');
    for (const stopword of ['what', 'is', 'the', 'of']) expect(terms).not.toContain(stopword);
    expect(terms).toEqual(['status', 'ticket', '742']);
  });

  it('regression: a Cyrillic question keeps its words, so the lexical arm still has matchers', () => {
    expect(queryTerms('Как запускать миграции')).toEqual(['как', 'запускать', 'миграции']);
  });

  it('regression: a CJK question keeps its content terms as bigrams, so the lexical arm still has matchers', () => {
    expect(queryTerms('数据库迁移')).toEqual(['数据', '据库', '库迁', '迁移']);
  });
});
