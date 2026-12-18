import { RECALL_STOPWORDS } from '@seanhogg/builderforce-memory/retrieval';
import { describe, expect, it } from 'vitest';
import {
  MAX_INDEXED_TERM_LENGTH, WEB_SEARCH_ANALYZER_ID, WEB_SEARCH_ANALYZER_VERSION, analyzerId, indexedContentFingerprint, rankLexical, termFrequencies, tokenize,
  type LexicalCandidate,
} from './textIndex';

const now = new Date('2026-08-11T00:00:00Z');

function candidate(id: string, terms: LexicalCandidate['terms']): LexicalCandidate {
  return { id, title: null, text: '', headings: [], wordCount: 100, publishedAt: now, crawledAt: now, domain: 'example.com', canonicalUrl: 'https://example.com', language: 'en', terms };
}

describe('regression: web search analyzer drops the SHARED stopwords and keeps its stemmer (MEM-G121)', () => {
  it('drops every memory RECALL_STOPWORDS word, including the question filler the old private list kept', () => {
    expect(tokenize('what is the best way to use it')).toEqual(['best', 'way']);
    expect(tokenize([...RECALL_STOPWORDS].join(' '))).toEqual([]);
  });

  it('a document term that is a shared stopword never scores', () => {
    const ranked = rankLexical('what battery', [
      candidate('filler', [{ term: 'what', titleFrequency: 5, headingFrequency: 0, bodyFrequency: 5, documentFrequency: 1 }]),
      candidate('hit', [{ term: 'battery', titleFrequency: 0, headingFrequency: 0, bodyFrequency: 1, documentFrequency: 1 }]),
    ], 10, 100, now);
    expect(ranked[0]?.id).toBe('hit');
    expect(ranked.find((row) => row.id === 'filler')?.scoring.bm25).toBe(0);
  });

  it('keeps the -ing / -ed / -ies stemming of the persisted index', () => {
    expect(tokenize('Batteries testing tested studies cells')).toEqual(['battery', 'test', 'test', 'study', 'cell']);
    expect(tokenize('access')).toEqual(['access']);
  });

  it('keeps an unspaced Chinese/Japanese run as ONE term (no bigrams in this analyzer)', () => {
    expect(tokenize('東京大学')).toEqual(['東京大学']);
    expect([...termFrequencies('東京大学 東京大学').entries()]).toEqual([['東京大学', 2]]);
  });

  it('drops terms too long for the web_search_terms column', () => {
    expect(tokenize(`${'x'.repeat(MAX_INDEXED_TERM_LENGTH + 1)} battery`)).toEqual(['battery']);
  });
});

describe('regression: the stored content fingerprint carries the analyzer identity', () => {
  it('is prefixed with the version and the stopword digest, so the unversioned (analyzer v1) fingerprint differs', () => {
    expect(WEB_SEARCH_ANALYZER_VERSION).toBeGreaterThanOrEqual(2);
    expect(WEB_SEARCH_ANALYZER_ID).toBe(analyzerId(RECALL_STOPWORDS));
    expect(WEB_SEARCH_ANALYZER_ID).toMatch(new RegExp(`^web-analyzer:${WEB_SEARCH_ANALYZER_VERSION}:[0-9a-f]{8}$`));
    const fingerprint = indexedContentFingerprint('Battery', 'Solid state battery research.');
    expect(fingerprint).toBe(`${WEB_SEARCH_ANALYZER_ID}\nBattery\nSolid state battery research.`);
    expect(fingerprint).not.toBe('Battery\nSolid state battery research.');
    expect(indexedContentFingerprint(null, 'x')).toBe(`${WEB_SEARCH_ANALYZER_ID}\n\nx`);
  });

  it('is stable for unchanged content under the same analyzer', () => {
    expect(indexedContentFingerprint('T', 'body')).toBe(indexedContentFingerprint('T', 'body'));
  });

  it('changes when the shared stopword set changes, with no manual version bump', () => {
    const current = analyzerId(['the', 'and', 'what']);
    const grown = analyzerId(['the', 'and', 'what', 'der', 'le', 'el']);
    expect(grown).not.toBe(current);
    expect(indexedContentFingerprint('T', 'body', grown)).not.toBe(indexedContentFingerprint('T', 'body', current));
  });

  it('is stable for the same stopword set, whatever its order or repeats', () => {
    expect(analyzerId(['what', 'the', 'and'])).toBe(analyzerId(['and', 'the', 'what', 'the']));
    expect(analyzerId(new Set(['the', 'and']))).toBe(analyzerId(['and', 'the']));
  });

  it('changes when the manual version is bumped for the same stopword set', () => {
    expect(analyzerId(['the'], 2)).not.toBe(analyzerId(['the'], 3));
  });
});
