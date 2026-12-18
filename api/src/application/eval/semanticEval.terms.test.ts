import { describe, expect, it } from 'vitest';
import { contentTermSet, coverage } from './semanticEval';

describe('contentTermSet (the shared recall tokenizer, de-duplicated)', () => {
  it('regression: "workers" and "worker" overlap — plurals fold', () => {
    expect(coverage(contentTermSet('cloudflare workers'), contentTermSet('the worker deploys on cloudflare'))).toBe(1);
  });

  it('regression: a Cyrillic word survives tokenisation', () => {
    expect(contentTermSet('Ответ про миграции').has('миграции')).toBe(true);
  });

  it('regression: "use" is a stopword and is dropped', () => {
    expect([...contentTermSet('use pgvector')]).toEqual(['pgvector']);
  });
});
