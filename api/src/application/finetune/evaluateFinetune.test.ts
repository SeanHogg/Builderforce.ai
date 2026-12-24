import { describe, expect, it, vi } from 'vitest';
import { evaluateFinetuneOutputs, finetuneJudge, readFinetuneEvaluation, type FinetuneJudgeService } from './evaluateFinetune';

function proxyResult(status: number, content: string | null) {
  const body = content === null ? {} : { choices: [{ message: { role: 'assistant', content } }] };
  return {
    response: new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
    resolvedModel: 'judge/model',
    resolvedVendor: 'openrouter',
    retries: 0,
    failovers: [],
  };
}

const service = (status: number, content: string | null): FinetuneJudgeService => ({
  complete: vi.fn().mockResolvedValue(proxyResult(status, content)) as unknown as FinetuneJudgeService['complete'],
});

const rows = [{ instruction: 'q', expected: 'a', actual: 'a' }];

describe('readFinetuneEvaluation', () => {
  it('clamps the stated rates and keeps a missing sub-score null', () => {
    expect(readFinetuneEvaluation({ score: 1.4, code_correctness: -1, details: 'ok' })).toEqual({
      score: 1, code_correctness: 0, reasoning_quality: null, hallucination_rate: null, details: 'ok',
    });
  });

  it('regression: a reply with no readable score is refused — never a 0.5 default', () => {
    expect(readFinetuneEvaluation({})).toBeNull();
    expect(readFinetuneEvaluation({ score: 'n/a' })).toBeNull();
    expect(readFinetuneEvaluation(null)).toBeNull();
    expect(readFinetuneEvaluation([0.9])).toBeNull();
  });
});

describe('evaluateFinetuneOutputs / finetuneJudge', () => {
  it('returns the judge verdict when the gateway answers', async () => {
    const out = await evaluateFinetuneOutputs(service(200, '{"score":0.8,"details":"good"}'), rows);
    expect(out).toMatchObject({ score: 0.8, details: 'good' });
    expect(await finetuneJudge(service(200, '{"score":0.8}')).judge(rows)).toBe(0.8);
  });

  it('regression: a failed or unreadable judge yields null — no neutral 0.5 fallback', async () => {
    expect(await evaluateFinetuneOutputs(service(500, null), rows)).toBeNull();
    expect(await evaluateFinetuneOutputs(service(200, 'not json'), rows)).toBeNull();
    expect(await finetuneJudge(service(200, '{"details":"no score"}')).judge(rows)).toBeNull();
  });

  it('asks nothing when there is nothing to judge', async () => {
    const s = service(200, '{"score":1}');
    expect(await evaluateFinetuneOutputs(s, [])).toBeNull();
    expect(s.complete).not.toHaveBeenCalled();
  });
});
