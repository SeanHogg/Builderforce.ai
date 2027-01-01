import { describe, expect, it, vi } from 'vitest';
import { modelIdentity, reviewRun, type AskReviewer, type ReviewRequest } from './reviewSessionAgentRun';
import { CHECK_KIND, STEP_KIND, boundedStep, type CheckInput, type RunRow, type StepType } from './sessionAgentRunModel';

const at = new Date('2026-12-31T12:00:00.000Z');
const row = (id: number, kind: string, status: string, input: unknown): RunRow =>
  ({ id, kind, parentRunId: 1, status, startedAt: at, finishedAt: null, updatedAt: at, error: null, input, output: null });
const step = (id: number, type: StepType, status = 'succeeded') => row(id, STEP_KIND, status, boundedStep({ eventId: `e${id}`, type, title: type }));
const check = row(50, CHECK_KIND, 'queued', { criterionId: 'a', text: 'The budget adds up' }) as RunRow & { input: CheckInput };

const request = (over: Partial<ReviewRequest> = {}): ReviewRequest => ({
  tenantId: 7, userId: 'u1', projectId: null, instructions: 'Fix the budget', workerModels: ['vendor/worker-1'], checks: [check],
  steps: [step(2, 'evidence'), step(3, 'note'), step(4, 'check', 'failed')], ...over,
});
const says = (verdict: string, evidence: unknown, model: string | null = 'vendor/reviewer-1'): AskReviewer =>
  vi.fn(async () => ({ value: { checks: [{ criterionId: 'a', verdict, evidence, reason: 'because' }] }, model }));
const verdict = async (ask: AskReviewer, over: Partial<ReviewRequest> = {}) => {
  const out = await reviewRun(request(over), ask);
  return { problem: out.problem, verdict: out.checks[0]!.verdict };
};

describe('reviewRun', () => {
  it('stores a pass that names evidence of this run', async () => {
    expect(await reviewRun(request(), says('passed', [2]))).toEqual({
      model: 'vendor/reviewer-1', problem: null, checks: [{ checkId: 50, verdict: 'passed', output: { evidence: [2], reason: 'because' } }],
    });
  });

  it.each([
    ['no evidence', []],
    ['evidence that is not in the run', [99]],
    ['what the agent said', [3]],
    ['a check that did not hold', [4]],
    ['something that is not a list', 'all of it'],
  ])('a pass that names %s is not checked', async (_what, evidence) => {
    expect(await verdict(says('passed', evidence))).toEqual({ problem: null, verdict: 'not_checked' });
  });

  it('keeps a failure, and a check that did not hold as its reason', async () => {
    const out = await reviewRun(request(), says('failed', [4]));
    expect(out.checks[0]).toMatchObject({ verdict: 'failed', output: { evidence: [4] } });
  });

  it('a reviewer that is one of the worker\'s models has judged nothing, however it is spelled', async () => {
    expect(await verdict(says('passed', [2], 'vendor/worker-1'))).toEqual({ problem: 'same_model', verdict: 'not_checked' });
    expect(await verdict(says('passed', [2], 'vendor/worker-1:free'))).toEqual({ problem: 'same_model', verdict: 'not_checked' });
    expect(modelIdentity('Vendor/Worker-1:free')).toBe(modelIdentity('vendor/worker-1'));
  });

  it('asks the gateway to route around every worker model', async () => {
    const ask = says('passed', [2]);
    await reviewRun(request({ workerModels: ['m-1', 'm-2'] }), ask);
    expect(ask).toHaveBeenCalledWith(expect.any(String), expect.any(String), ['m-1', 'm-2']);
  });

  it('does not ask when nobody can be shown to be independent, or there is nothing to judge', async () => {
    const ask = says('passed', [2]);
    expect(await verdict(ask, { workerModels: [] })).toEqual({ problem: 'worker_model_unknown', verdict: 'not_checked' });
    expect(await verdict(ask, { steps: [step(3, 'note')] })).toEqual({ problem: 'no_evidence', verdict: 'not_checked' });
    expect(await reviewRun(request({ checks: [] }), ask)).toEqual({ model: null, problem: null, checks: [] });
    expect(ask).not.toHaveBeenCalled();
  });

  it('a reviewer that did not answer, cannot be identified or answered nonsense leaves the criterion not checked', async () => {
    expect(await verdict(async () => null)).toEqual({ problem: 'reviewer_unavailable', verdict: 'not_checked' });
    expect(await verdict(says('passed', [2], null))).toEqual({ problem: 'reviewer_unavailable', verdict: 'not_checked' });
    expect(await verdict(async () => ({ value: 'passed', model: 'vendor/reviewer-1' }))).toEqual({ problem: null, verdict: 'not_checked' });
    expect(await verdict(says('excellent', [2]))).toEqual({ problem: null, verdict: 'not_checked' });
  });
});
