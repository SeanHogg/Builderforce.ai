import { describe, it, expect } from 'vitest';
import { bm25Search, contentTokens } from '@seanhogg/builderforce-memory/retrieval';
import { inScope, retrieveLexical, type LexicalDoc } from './lexicalRetriever.js';

const docs: LexicalDoc[] = [
  { id: 'a', tenantId: 1, text: 'Refunds are issued within a 30 day window from purchase.' },
  { id: 'b', tenantId: 1, text: 'Our office is open Monday to Friday, nine to five.' },
  { id: 'c', tenantId: 1, text: 'To request a refund, email support with your order id.' },
];

describe('retrieveLexical', () => {
  it('ranks in the exact BM25 order of the shared primitive and tokenizer', () => {
    const out = retrieveLexical('refund order', docs, { topK: 5, scope: 'prescoped' });
    const expected = bm25Search('refund order', docs.map((d) => ({ id: d.id, text: d.text })), { tokenize: contentTokens });
    expect(out.map((p) => [p.id, p.score])).toEqual(expected.map((h) => [h.id, h.score]));
    expect(out.every((p) => p.text.length > 0)).toBe(true);
  });

  it('respects topK and returns [] for an empty query, empty corpus, zero topK or no overlap', () => {
    expect(retrieveLexical('refund', docs, { topK: 1, scope: 'prescoped' })).toHaveLength(1);
    expect(retrieveLexical('   ', docs, { topK: 5, scope: 'prescoped' })).toEqual([]);
    expect(retrieveLexical('refund', [], { topK: 5, scope: 'prescoped' })).toEqual([]);
    expect(retrieveLexical('refund', docs, { topK: 0, scope: 'prescoped' })).toEqual([]);
    expect(retrieveLexical('zzzz nonexistent', docs, { topK: 5, scope: 'prescoped' })).toEqual([]);
  });

  it('a plural question finds a singular passage (the shared tokenizer folds plurals)', () => {
    expect(retrieveLexical('refunds', docs, { topK: 5, scope: 'prescoped' }).map((p) => p.id).sort()).toEqual(['a', 'c']);
  });

  it('regression: a query whose only overlap is stopwords returns nothing', () => {
    expect(retrieveLexical('what is the to a', docs, { topK: 5, scope: 'prescoped' })).toEqual([]);
  });

  it('regression: a CJK query hits the passage that contains its words', () => {
    const cjk: LexicalDoc[] = [
      { id: 'db', text: '计费服务的数据库迁移分两次部署' },
      { id: 'other', text: '客户支持一天内升级账单投诉' },
    ];
    expect(retrieveLexical('数据库迁移', cjk, { topK: 5, scope: 'prescoped' }).map((p) => p.id)).toEqual(['db']);
  });

  it('regression: a cross-tenant document never comes back, even as the best match', () => {
    const foreign: LexicalDoc = { id: 'evil', tenantId: 2, text: 'refund refund refund refund request order' };
    const out = retrieveLexical('refund request order', [...docs, foreign], { topK: 10, scope: { tenantId: 1 } });
    expect(out.length).toBeGreaterThan(0);
    expect(out.map((p) => p.id)).not.toContain('evil');
    // Only the foreign doc matches → nothing, not a leak.
    expect(retrieveLexical('refund', [foreign], { topK: 5, scope: { tenantId: 1 } })).toEqual([]);
  });

  it('regression: a scoped retrieve fails closed on a doc with no tenant', () => {
    const untagged: LexicalDoc = { id: 'u', text: 'refund' };
    expect(retrieveLexical('refund', [untagged], { topK: 5, scope: { tenantId: 1 } })).toEqual([]);
  });
});

describe('inScope', () => {
  it('requires the tenant to match', () => {
    expect(inScope({ id: '1', text: '', tenantId: 1 }, { tenantId: 1 })).toBe(true);
    expect(inScope({ id: '1', text: '', tenantId: 2 }, { tenantId: 1 })).toBe(false);
    expect(inScope({ id: '1', text: '' }, { tenantId: 1 })).toBe(false);
  });
});
