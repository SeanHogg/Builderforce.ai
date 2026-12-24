import { describe, expect, it } from 'vitest';
import { readContainerRunToken, QA_RUNNER_TOKEN_TYPE, type ContainerRunClaims, type ContainerRunRequest } from '../auth/containerRunTokens';
import { verifyJwt } from '../../infrastructure/auth/JwtService';
import { TRAIN_JOB_TOKEN_TTL_SECONDS, TRAIN_JOB_TOKEN_TYPE, mintTrainJobToken, trainJobTokenAuthorizer } from './trainJobToken';
import { FakeTrainingJobs, JOB_TRACE } from './trainingFakes.testUtil';
import { FakeArtifactRepository } from '../modelArtifacts/modelArtifactFakes.testUtil';
import { seedEvalArtifact } from '../modelArtifacts/evalFixtures.testUtil';

const ENV = { JWT_SECRET: 'unit-secret' } as never;
const bearer = (t: string) => `Bearer ${t}`;

async function harness(jobOverrides: Parameters<FakeTrainingJobs['seed']>[0] = {}) {
  const jobs = new FakeTrainingJobs();
  jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B', ...jobOverrides });
  jobs.seed({ id: 'job-2', executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B', traceId: 'other0000000000000000000000000000' });
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, ART_MINE);
  await seedEvalArtifact(artifacts, ART_OTHER);
  artifacts.rows.get(ART_MINE)!.sourceJobId = 'job-1';
  artifacts.rows.get(ART_OTHER)!.sourceJobId = 'job-2';
  const lookups: string[] = [];
  const findById = artifacts.findById.bind(artifacts);
  artifacts.findById = async (tenantId: number, id: string) => { lookups.push(id); return findById(tenantId, id); };
  const authorize = trainJobTokenAuthorizer(() => ({ jobs, artifacts }));
  const claims: ContainerRunClaims = { typ: TRAIN_JOB_TOKEN_TYPE, xt: 7, rid: 'job-1', iat: 0, exp: 0 };
  const ask = (method: string, path: string, body: unknown = {}, over: Partial<ContainerRunClaims> = {}) => {
    const req: ContainerRunRequest = { method, path, claims: { ...claims, ...over }, db: {} as never, readJson: async () => body };
    return authorize(req);
  };
  return { ask, jobs, lookups };
}

const span = (traceId: string, kind = 'own_model.train') => ({ kind, traceId, attributes: {} });
/** Artifact ids are uuids (a uuid column); a non-uuid never reaches the lookup. */
const ART_MINE = '00000000-0000-4000-8000-00000000a001';
const ART_OTHER = '00000000-0000-4000-8000-00000000a002';

describe('the notebook job token', () => {
  it('names one job of one tenant for 24 hours, and is no session', async () => {
    const now = new Date('2026-12-23T00:00:00Z');
    const token = await mintTrainJobToken(ENV, { tenantId: 7, jobId: 'job-1' }, now);
    const claims = await readContainerRunToken(ENV, bearer(token), TRAIN_JOB_TOKEN_TYPE);
    expect(claims).toMatchObject({ typ: TRAIN_JOB_TOKEN_TYPE, xt: 7, rid: 'job-1' });
    expect(claims!.exp - claims!.iat).toBe(TRAIN_JOB_TOKEN_TTL_SECONDS);
    expect(TRAIN_JOB_TOKEN_TTL_SECONDS).toBe(24 * 60 * 60);
    await expect(verifyJwt(token, 'unit-secret')).rejects.toThrow();
  });

  it('is refused once expired, under another secret, and as another run token type', async () => {
    const issued = new Date(Date.now() - (TRAIN_JOB_TOKEN_TTL_SECONDS + 60) * 1000);
    const expired = await mintTrainJobToken(ENV, { tenantId: 7, jobId: 'job-1' }, issued);
    expect(await readContainerRunToken(ENV, bearer(expired), TRAIN_JOB_TOKEN_TYPE)).toBeNull();
    const live = await mintTrainJobToken(ENV, { tenantId: 7, jobId: 'job-1' });
    expect(await readContainerRunToken({ JWT_SECRET: 'other' } as never, bearer(live), TRAIN_JOB_TOKEN_TYPE)).toBeNull();
    expect(await readContainerRunToken(ENV, bearer(live), QA_RUNNER_TOKEN_TYPE)).toBeNull();
  });
});

describe('trainJobTokenAuthorizer — deny by default', () => {
  it('admits the five job endpoints for its own job', async () => {
    const { ask } = await harness();
    expect(await ask('GET', '/api/ide/training/job-1/dataset')).toBe(true);
    expect(await ask('PUT', '/api/ide/training/job-1')).toBe(true);
    expect(await ask('POST', '/api/models/artifacts')).toBe(true);
    expect(await ask('POST', `/api/models/artifacts/${ART_MINE}/evals`)).toBe(true);
    expect(await ask('POST', '/api/telemetry/spans', [span(JOB_TRACE), span(JOB_TRACE, 'own_model.eval')])).toBe(true);
  });

  it('admits the chunked upload endpoints (the use cases bind each upload to the job that opened it)', async () => {
    const { ask } = await harness();
    const id = '11111111-2222-4333-8444-555555555555';
    expect(await ask('POST', '/api/models/artifacts/uploads')).toBe(true);
    expect(await ask('PUT', `/api/models/artifacts/uploads/${id}/parts/3`)).toBe(true);
    expect(await ask('POST', `/api/models/artifacts/uploads/${id}/complete`)).toBe(true);
    expect(await ask('DELETE', `/api/models/artifacts/uploads/${id}`)).toBe(true);
    expect(await ask('GET', `/api/models/artifacts/uploads/${id}`)).toBe(false);
    expect(await ask('PUT', `/api/models/artifacts/uploads/${id}/parts/x`)).toBe(false);
  });

  it('refuses another job (path, artifact, trace)', async () => {
    const { ask } = await harness();
    expect(await ask('GET', '/api/ide/training/job-2/dataset')).toBe(false);
    expect(await ask('PUT', '/api/ide/training/job-2')).toBe(false);
    expect(await ask('POST', `/api/models/artifacts/${ART_OTHER}/evals`)).toBe(false);
    expect(await ask('POST', '/api/models/artifacts/00000000-0000-4000-8000-00000000ffff/evals')).toBe(false);
    expect(await ask('POST', '/api/telemetry/spans', [span('other0000000000000000000000000000')])).toBe(false);
  });

  it('regression: a non-uuid artifact id is refused without reaching the uuid column', async () => {
    const { ask, lookups } = await harness();
    expect(await ask('POST', '/api/models/artifacts/art-mine/evals')).toBe(false);
    expect(await ask('POST', "/api/models/artifacts/1' or '1'='1/evals")).toBe(false);
    expect(lookups).toEqual([]);
  });

  it('refuses a wrong tenant: the job is looked up in the token tenant only', async () => {
    const { ask } = await harness();
    expect(await ask('PUT', '/api/ide/training/job-1', {}, { xt: 8 })).toBe(false);
  });

  it('refuses every endpoint not in its scope', async () => {
    const { ask } = await harness();
    expect(await ask('GET', '/api/ide/training/job-1')).toBe(false);
    expect(await ask('DELETE', '/api/ide/training/job-1')).toBe(false);
    expect(await ask('GET', '/api/models/artifacts')).toBe(false);
    expect(await ask('POST', '/api/models/artifacts/art-mine/evaluate')).toBe(false);
    expect(await ask('POST', '/api/tenant-models/x/artifact')).toBe(false);
    expect(await ask('GET', '/api/telemetry/spans')).toBe(false);
    expect(await ask('POST', '/api/ide/training/job-1/notebook')).toBe(false);
    expect(await ask('POST', '/api/ide/training')).toBe(false);
  });

  it('refuses spans that are not own_model.*, or an empty batch', async () => {
    const { ask } = await harness();
    expect(await ask('POST', '/api/telemetry/spans', [span(JOB_TRACE, 'llm.call')])).toBe(false);
    expect(await ask('POST', '/api/telemetry/spans', [span(JOB_TRACE), span('other0000000000000000000000000000')])).toBe(false);
    expect(await ask('POST', '/api/telemetry/spans', [])).toBe(false);
  });

  it('is dead once the job has ended, and never acts for a job that is not a notebook job', async () => {
    for (const status of ['completed', 'failed', 'cancelled']) {
      const { ask } = await harness({ status });
      expect(await ask('PUT', '/api/ide/training/job-1')).toBe(false);
    }
    const { ask } = await harness({ executor: 'browser-webgpu' });
    expect(await ask('POST', '/api/models/artifacts')).toBe(false);
  });
});
