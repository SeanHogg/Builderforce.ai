import { describe, expect, it } from 'vitest';
import { memoryRecallRelevance, rankMemoryArms } from './memoryRecallRanking.js';
import { rankRecallCandidates, type RecalledRow } from './recallFixture.js';
import {
  RECALL_RELEVANCE_FLOORS,
  clearsRelevanceFloor,
  judgeRecallRelevance,
  lexicalRelevance,
  requiredTermMatches,
  termMatches,
} from './recallRelevance.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);

function row(over: Partial<RecalledRow> & { key: string; content: string }): RecalledRow {
  return {
    id: `scoped:${over.scopeKind ?? 'tenant'}:${over.key}`,
    scopeKind: 'tenant',
    origin: 'agent',
    expiresAt: null,
    vectorScore: 0,
    importance: 0.5,
    updatedAt: new Date(T0),
    ...over,
  };
}

describe('lexicalRelevance', () => {
  it('normalises BM25 so the best doc in the pool is 1 and the rest are in (0, 1]', () => {
    const scores = lexicalRelevance('invoice pdf storage', [
      { id: 'best', text: 'Invoice PDFs: storage is R2; every invoice PDF lands there.' },
      { id: 'partial', text: 'Invoice numbers are sequential.' },
    ]);
    expect(scores.get('best')).toBe(1);
    const partial = scores.get('partial') ?? 0;
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
  });

  it('leaves out a doc that shares no content term with the query', () => {
    const scores = lexicalRelevance('what is the invoice', [
      { id: 'match', text: 'invoice numbering' },
      { id: 'stopwords-only', text: 'what is the plan' },
    ]);
    expect([...scores.keys()]).toEqual(['match']);
  });

  it('is empty for an all-stopword query or an empty pool', () => {
    expect(lexicalRelevance('what is the', [{ id: 'a', text: 'what is the plan' }]).size).toBe(0);
    expect(lexicalRelevance('invoice', []).size).toBe(0);
  });
});

describe('termMatches', () => {
  it('counts the distinct query content terms the text mentions', () => {
    expect(termMatches('deploy window friday', 'Deploys are allowed Monday to Thursday; no Friday window.')).toEqual({ matched: 3, total: 3 });
    expect(termMatches('deploy window kubernetes autoscaling', 'deploy window')).toEqual({ matched: 2, total: 4 });
  });

  it('matches a longer term the way the ILIKE arm does — inside a longer word', () => {
    expect(termMatches('deploy', 'Production deploys')).toEqual({ matched: 1, total: 1 });
  });

  it('matches a term shorter than three characters only as a whole word', () => {
    expect(termMatches('id', 'idempotent orders')).toEqual({ matched: 0, total: 1 });
    expect(termMatches('id', 'the order id is unique')).toEqual({ matched: 1, total: 1 });
    expect(termMatches('python 3', 'python 3.12 only')).toEqual({ matched: 2, total: 2 });
    expect(termMatches('python 3', 'python 2023')).toEqual({ matched: 1, total: 2 });
  });

  it('normalises the text (NFKC, lowercase) before matching', () => {
    expect(termMatches('café', 'CAFE\u0301 menu'.normalize('NFD'))).toEqual({ matched: 1, total: 1 });
    expect(termMatches('invoice', 'ＩＮＶＯＩＣＥ')).toEqual({ matched: 1, total: 1 });
  });

  it('has no terms for an all-stopword query', () => {
    expect(termMatches('what is the', 'what is the plan')).toEqual({ matched: 0, total: 0 });
  });
});

describe('requiredTermMatches', () => {
  it('is half the terms, rounded up, capped at three', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 12].map((n) => requiredTermMatches(n))).toEqual([1, 1, 2, 2, 3, 3, 3, 3]);
  });

  it('cannot be met by a query with no content terms', () => {
    expect(requiredTermMatches(0)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('clearsRelevanceFloor', () => {
  it('pins the floors: a conservative 0.3 vector floor (fixture-tuned, pending production), coverage 0.5, at most 3 terms', () => {
    expect(RECALL_RELEVANCE_FLOORS).toEqual({ vector: 0.3, coverage: 0.5, maxRequiredTerms: 3 });
  });

  it('passes on either floor, inclusively, and fails below both', () => {
    const { vector } = RECALL_RELEVANCE_FLOORS;
    expect(clearsRelevanceFloor({ vectorScore: vector, matched: 0, total: 4 })).toBe(true);
    expect(clearsRelevanceFloor({ vectorScore: 0, matched: 2, total: 4 })).toBe(true);
    expect(clearsRelevanceFloor({ vectorScore: vector - 0.01, matched: 1, total: 4 })).toBe(false);
    expect(clearsRelevanceFloor({ vectorScore: 0, matched: 0, total: 0 })).toBe(false);
  });

  it('takes explicit floors', () => {
    expect(clearsRelevanceFloor({ vectorScore: 0.2, matched: 0, total: 1 }, { vector: 0.1, coverage: 1, maxRequiredTerms: 3 })).toBe(true);
  });

  it('regression: a long question is not held to mentioning half its words — 3 of 8 terms is enough, 1 is not', () => {
    const query = 'invoice pdf storage bucket tenant retention region encryption';
    const answer = row({ key: 'invoice-pdf', content: 'Invoice PDFs live in the R2 bucket.' });
    const weak = row({ key: 'numbering', content: 'Invoice numbers are sequential.' });
    expect(termMatches(query, answer.content).matched).toBe(3);
    expect(termMatches(query, weak.content).matched).toBe(1);
    const judge = judgeRecallRelevance([answer, weak], { query, textOf: (r) => r.content });
    expect(judge.clears(answer)).toBe(true);
    expect(judge.clears(weak)).toBe(false);
  });
});

describe('judgeRecallRelevance', () => {
  it('judges a row found by both arms once, on its own text', () => {
    const both = row({ key: 'k', content: 'invoice pdf storage', vectorScore: 0.9 });
    const judge = judgeRecallRelevance([both, { ...both, vectorScore: 0 }], { query: 'invoice', textOf: (r) => r.content });
    expect(judge.lexical(both)).toBe(1);
    expect(judge.clears(both)).toBe(true);
  });
});

describe('rankMemoryArms with relevance', () => {
  it('without a query keeps the pre-fix scoring and drops nothing', () => {
    const unrelated = row({ key: 'unrelated', content: 'standups are at 09:30' });
    expect(rankMemoryArms([], [unrelated], T0)).toHaveLength(1);
  });

  it('drops a candidate that clears neither floor', () => {
    const unrelated = row({ key: 'unrelated', content: 'standups are at 09:30' });
    const match = row({ key: 'match', content: 'invoice pdfs are stored in r2' });
    const ranked = rankMemoryArms([], [unrelated, match], T0, { query: 'invoice pdf storage', textOf: (r) => r.content });
    expect(ranked.map((c) => c.row.key)).toEqual(['match']);
  });

  it('keeps a vector hit above the vector floor even with no term overlap', () => {
    const semantic = row({ key: 'semantic', content: 'charges are billed monthly', vectorScore: RECALL_RELEVANCE_FLOORS.vector });
    const ranked = rankMemoryArms([semantic], [], T0, { query: 'invoice cadence', textOf: (r) => r.content });
    expect(ranked.map((c) => c.row.key)).toEqual(['semantic']);
  });
});

describe('memoryRecallRelevance', () => {
  it('judges a query with content terms on key + content', () => {
    const relevance = memoryRecallRelevance<RecalledRow>('invoice storage');
    expect(relevance?.query).toBe('invoice storage');
    expect(relevance?.textOf(row({ key: 'invoice-pdf', content: 'stored in r2' }))).toBe('invoice-pdf\nstored in r2');
  });

  it('is undefined for a blank or content-free query, which keeps the importance-first listing', () => {
    expect(memoryRecallRelevance(undefined)).toBeUndefined();
    expect(memoryRecallRelevance('   ')).toBeUndefined();
    expect(memoryRecallRelevance('what is the')).toBeUndefined();
  });
});

describe('rankRecallCandidates relevance (MEM-G001)', () => {
  it('regression: a no-answer query whose only overlap is stopwords returns nothing', () => {
    // The old ILIKE arm matched these on "what", "is", "the"; importance alone ranked them.
    const text = [
      row({ key: 'ticket-status-updates', content: 'What the team does: post every update to the channel.', importance: 0.9 }),
      row({ key: 'deploy-window', content: 'The deploy window is Monday to Thursday.', importance: 0.8 }),
    ];
    const query = 'what is the kubernetes cluster autoscaling limit';
    expect(rankRecallCandidates({ vector: [], text, now: T0 }).length).toBe(2);
    expect(rankRecallCandidates({ vector: [], text, now: T0, query })).toEqual([]);
  });

  it('regression: a lexically better match outranks a more important but unrelated fact', () => {
    const important = row({
      key: 'finance-reconcile', content: 'Stored invoice totals are reconciled nightly by the finance job.',
      importance: 0.95, updatedAt: new Date(T0 - DAY),
    });
    const match = row({
      key: 'invoice-pdf', content: 'Invoice PDFs are stored in R2 under invoices/<tenant>/<id>.pdf.',
      importance: 0.5, updatedAt: new Date(T0 - 30 * DAY),
    });
    const query = 'where are invoice PDFs stored';
    // The symptom: weight alone puts the important fact first.
    expect(rankRecallCandidates({ vector: [], text: [important, match], now: T0 }).map((c) => c.key))
      .toEqual(['finance-reconcile', 'invoice-pdf']);
    expect(rankRecallCandidates({ vector: [], text: [important, match], now: T0, query }).map((c) => c.key))
      .toEqual(['invoice-pdf', 'finance-reconcile']);
  });

  it('applies the floor after the specificity collapse, so an irrelevant override still shadows its default', () => {
    const tenantDefault = row({ key: 'release-cadence', content: 'Releases ship every monday and thursday.', importance: 1 });
    const ticketOverride = row({
      key: 'release-cadence', scopeKind: 'ticket', id: 'scoped:ticket:release-cadence', content: 'Hotfix only.', importance: 0.1,
    });
    const ranked = rankRecallCandidates({ vector: [], text: [tenantDefault, ticketOverride], now: T0, query: 'monday thursday schedule' });
    expect(ranked).toEqual([]);
  });
});
