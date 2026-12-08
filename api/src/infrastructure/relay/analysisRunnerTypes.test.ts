import { describe, expect, it } from 'vitest';
import { analysisPlanConfig } from '../../application/repoanalysis/analysisPlan';
import { ARTIFACT_TITLES, newCursor, safeJson, type StartBody } from './analysisRunnerTypes';
import { ARTIFACT_KINDS } from '../../application/repoanalysis/types';

const body: StartBody = {
  runId: 'run-1',
  projectId: 4,
  tenantId: 9,
  effectivePlan: 'free',
  projectName: 'Acme',
  repoIds: ['r1'],
};

describe('newCursor', () => {
  it('starts every counter at zero and nothing failed', () => {
    const cursor = newCursor(body, { taskId: null, executionId: null }, { stage: 'fetching', repoQueue: ['r1'], artifactQueue: [] });

    expect(cursor).toMatchObject({
      runId: 'run-1', projectId: 4, tenantId: 9, stage: 'fetching', repoQueue: ['r1'],
      repoCursor: 0, repoAttempts: 0, artifactCursor: 0, tokensUsed: 0, anyArtifactFailed: false,
    });
  });

  it('defaults the optional identifiers to null', () => {
    const cursor = newCursor(body, { taskId: null, executionId: null }, { stage: 'fetching', repoQueue: [], artifactQueue: [] });

    expect(cursor).toMatchObject({ segmentId: null, triggeredBy: null, taskId: null, executionId: null });
  });

  it('takes the board rows from the origin it is given', () => {
    const cursor = newCursor(body, { taskId: 31, executionId: 77 }, { stage: 'analyzing', repoQueue: [], artifactQueue: ['diagnostic'] });

    expect(cursor).toMatchObject({ taskId: 31, executionId: 77, stage: 'analyzing', artifactQueue: ['diagnostic'] });
  });

  it('regression: the token budget is the plan\'s, for a start and a retry alike', () => {
    const retryBody = { ...body, effectivePlan: 'pro', kinds: ['diagnostic' as const] };

    const first = newCursor(body, { taskId: null, executionId: null }, { stage: 'fetching', repoQueue: [], artifactQueue: [] });
    const retried = newCursor(retryBody, { taskId: null, executionId: null }, { stage: 'analyzing', repoQueue: [], artifactQueue: retryBody.kinds });

    expect(first.tokenBudget).toBe(analysisPlanConfig('free').tokenBudget);
    expect(retried.tokenBudget).toBe(analysisPlanConfig('pro').tokenBudget);
  });
});

describe('safeJson', () => {
  it('parses valid JSON', () => {
    expect(safeJson<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
  });

  it('is null for malformed or absent JSON', () => {
    expect(safeJson('{nope')).toBeNull();
    expect(safeJson(null)).toBeNull();
  });
});

describe('ARTIFACT_TITLES', () => {
  it('titles every artifact kind', () => {
    for (const kind of ARTIFACT_KINDS) expect(ARTIFACT_TITLES[kind]).toBeTruthy();
  });
});
