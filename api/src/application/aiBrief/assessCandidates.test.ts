import { beforeEach, describe, expect, it, vi } from 'vitest';

const llm = vi.hoisted(() => ({ completeJson: vi.fn() }));
vi.mock('../llm/completeJson', async (orig) => ({
  ...(await orig<typeof import('../llm/completeJson')>()),
  completeJson: llm.completeJson,
}));

const reported = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => reported);

import type { Candidate } from './briefPorts';
import { ASSESS_BATCH_SIZE, assessCandidates, parseAssessment } from './assessCandidates';

const dispatch = { kind: 'ide', env: {} } as never;

const candidate = (n: number, overrides: Partial<Candidate> = {}): Candidate => ({
  sourceKey: 'hf-blog',
  fingerprint: `fp${n}`,
  url: `https://example.test/${n}`,
  title: `Title ${n}`,
  publishedAt: '2026-12-04T00:00:00.000Z',
  summary: `About ${n}. Code at https://github.com/acme/repo${n}.`,
  ...overrides,
});

const good = (index: number, overrides: Record<string, unknown> = {}) => ({
  index,
  category: 'local-inference',
  summary: 'It runs models locally.',
  whyItMatters: 'Cuts our spend.',
  evidence: 'verified',
  maturity: 'beta',
  novelty: 4,
  relevance: 5,
  repoUrl: null,
  license: 'MIT',
  benchmark: null,
  ...overrides,
});

beforeEach(() => vi.clearAllMocks());

describe('parseAssessment', () => {
  it('builds a scored item from a valid answer', () => {
    const item = parseAssessment(good(0), candidate(1));
    expect(item).toMatchObject({ category: 'local-inference', fingerprint: 'fp1', license: 'MIT', repoUrl: null });
    // relevance 5*2 + novelty 4 + beta 2 + verified 3
    expect(item?.score).toBe(19);
  });

  it('rejects an invented category, evidence or maturity', () => {
    expect(parseAssessment(good(0, { category: 'quantum-vibes' }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { evidence: 'proven' }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { maturity: 'stable' }), candidate(1))).toBeNull();
  });

  it('rejects nulls and blanks in required fields and out-of-range scores', () => {
    expect(parseAssessment(good(0, { summary: null }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { whyItMatters: '  ' }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { relevance: null }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { novelty: 6 }), candidate(1))).toBeNull();
    expect(parseAssessment(good(0, { novelty: 2.5 }), candidate(1))).toBeNull();
  });

  it('keeps a repoUrl the candidate text contains and nulls one the model invented', () => {
    expect(parseAssessment(good(0, { repoUrl: 'https://github.com/acme/repo1' }), candidate(1))?.repoUrl)
      .toBe('https://github.com/acme/repo1');
    expect(parseAssessment(good(0, { repoUrl: 'https://github.com/made/up' }), candidate(1))?.repoUrl).toBeNull();
    expect(parseAssessment(good(0, { repoUrl: 'not a url' }), candidate(1))?.repoUrl).toBeNull();
  });
});

describe('assessCandidates', () => {
  it('sends batches of ten through the operator pool and keeps only valid items', async () => {
    const candidates = Array.from({ length: 12 }, (_, i) => candidate(i));
    llm.completeJson
      .mockResolvedValueOnce({ ok: true, value: [...Array.from({ length: 10 }, (_, i) => good(i))] })
      .mockResolvedValueOnce({ ok: true, value: [good(0), good(1, { category: 'nope' })] });

    const result = await assessCandidates(dispatch, candidates);

    expect(ASSESS_BATCH_SIZE).toBe(10);
    expect(llm.completeJson).toHaveBeenCalledTimes(2);
    expect(llm.completeJson.mock.calls[0]![0]).toEqual(dispatch);
    expect(result.assessed).toHaveLength(11);
    expect(result.droppedItems).toBe(1);
    expect(result.failedBatches).toBe(0);
  });

  it('reports a failed batch with its source keys and stores nothing from it', async () => {
    llm.completeJson.mockResolvedValueOnce({ ok: false, reason: 'gateway', status: 502, detail: 'gateway returned 502' });

    const result = await assessCandidates(dispatch, [candidate(1, { sourceKey: 'metr' }), candidate(2, { sourceKey: 'epoch-ai' })]);

    expect(result).toEqual({ assessed: [], failedBatches: 1, droppedItems: 0 });
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reported.reportCaughtError.mock.calls[0]![1]).toMatchObject({
      operation: 'assessBatch',
      context: { sourceKeys: ['metr', 'epoch-ai'] },
    });
  });

  it('ignores answers for indexes outside the batch and duplicate indexes', async () => {
    llm.completeJson.mockResolvedValueOnce({ ok: true, value: [good(0), good(0), good(7)] });
    const result = await assessCandidates(dispatch, [candidate(1), candidate(2)]);
    expect(result.assessed).toHaveLength(1);
    expect(result.droppedItems).toBe(1);
  });

  it('does not call the model when there is nothing to assess', async () => {
    expect(await assessCandidates(dispatch, [])).toEqual({ assessed: [], failedBatches: 0, droppedItems: 0 });
    expect(llm.completeJson).not.toHaveBeenCalled();
  });
});
