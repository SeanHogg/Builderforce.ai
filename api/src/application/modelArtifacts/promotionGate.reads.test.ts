import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EvalVerdictRecord, ModelEvalRecord } from './modelEvalRepository';
import { decidePromotion, evaluatePromotion } from './promotionGate';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (_err: unknown, details: { operation?: unknown }) => void reported.push(details.operation),
}));
afterEach(() => void reported.splice(0));

const INPUT = { tenantId: 7, candidateArtifactId: 'cand', incumbentArtifactId: 'inc', datasetId: 'ds-1' };
const evalOf = (scored: boolean) => ({ scored, metrics: { rowScores: Array.from({ length: 20 }, (_, i) => 0.6 + (i % 2) / 50) } }) as unknown as ModelEvalRecord;
const NO_SCORED_CANDIDATE = { promote: false, reason: 'the candidate has no scored eval on this dataset' };

describe('evaluatePromotion — its two eval reads', () => {
  it('regression: the candidate and the incumbent are read together', async () => {
    const waiting: Array<() => void> = [];
    // Answers only once BOTH reads were asked for: a sequential read would never finish.
    const latestFor = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
        if (waiting.length === 2) waiting.forEach((release) => release());
      });
      return evalOf(true);
    });
    await evaluatePromotion({ evals: { latestFor } }, INPUT);
    expect(latestFor).toHaveBeenCalledTimes(2);
  });

  it.each([['none', null], ['unscored', evalOf(false)]])('regression: a candidate eval that is %s is the answer, though the incumbent read failed (reported)', async (_name, candidate) => {
    const latestFor = async (_tenant: number, id: string) => {
      if (id === 'inc') throw new Error('db');
      return candidate;
    };
    expect(await evaluatePromotion({ evals: { latestFor } }, INPUT)).toEqual(NO_SCORED_CANDIDATE);
    expect(reported).toEqual(['latestIncumbent']);
  });

  it('a scored candidate cannot be judged without its incumbent: that failure still surfaces', async () => {
    const latestFor = async (_tenant: number, id: string) => {
      if (id === 'inc') throw new Error('db');
      return evalOf(true);
    };
    await expect(evaluatePromotion({ evals: { latestFor } }, INPUT)).rejects.toThrow('db');
    expect(reported).toEqual([]);
  });

  it('regression: a verdict read without row samples is no arm of the comparison (a type error)', () => {
    const verdict = { scored: true, metrics: { rougeL: 0.9 } } as EvalVerdictRecord;
    const ids = { candidateArtifactId: 'cand', incumbentArtifactId: 'inc' };
    expect(decidePromotion(verdict, 'none', ids).promote).toBe(true);
    // @ts-expect-error a page's verdict record carries no rowScores
    expect(decidePromotion(verdict, null, ids).promote).toBe(false);
  });
});
