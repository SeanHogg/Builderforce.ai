/**
 * The route half of the training-job writes (ideTrainingRoutes): parsing, the use-case result →
 * HTTP mapping, and the regressions of what moved out of ideRoutes. The use cases are covered
 * by application/training/*.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
/** The caller's role and whether the job's project is in their tenant — set per test. */
const access = vi.hoisted(() => ({ role: 'developer', projectInTenant: true }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'user-abc');
    c.set('role', access.role);
    c.set('db', {});
    await next();
  },
}));
vi.mock('../middleware/trainJobTokenAuth', () => ({
  trainJobTokenOrSession: () => async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('role', access.role);
    c.set('db', {});
    await next();
  },
}));
vi.mock('../../application/project/projectOwnership', () => ({ projectInTenant: async () => access.projectInTenant }));

const uc = vi.hoisted(() => ({
  createTrainingJob: vi.fn(),
  recordTrainingUpdate: vi.fn(),
  storeJobArtifact: vi.fn(),
  readJobDataset: vi.fn(),
  readTrainingJobView: vi.fn(),
  findForTenant: vi.fn(),
  appendLog: vi.fn(),
}));
vi.mock('../../application/training/createTrainingJob', () => ({ createTrainingJob: uc.createTrainingJob }));
vi.mock('../../application/training/recordTrainingUpdate', () => ({ recordTrainingUpdate: uc.recordTrainingUpdate }));
vi.mock('../../application/training/storeJobArtifact', () => ({ storeJobArtifact: uc.storeJobArtifact }));
vi.mock('../../application/training/readJobDataset', () => ({ readJobDataset: uc.readJobDataset }));
vi.mock('../../application/training/trainingJobView', () => ({ readTrainingJobView: uc.readTrainingJobView }));
vi.mock('../../application/training/trainingServices', () => ({
  createTrainingJobDeps: () => ({}),
  recordTrainingUpdateDeps: () => ({}),
  storeJobArtifactDeps: () => ({}),
  readJobDatasetDeps: () => ({}),
  trainingJobs: () => ({ findForTenant: uc.findForTenant, appendLog: uc.appendLog }),
}));
vi.mock('../../application/training/trainJobToken', () => ({ mintTrainJobToken: async () => 'SECRET.JOB.TOKEN' }));

const { createIdeTrainingRoutes } = await import('./ideTrainingRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(path: string, init: RequestInit = {}) {
  const router = createIdeTrainingRoutes();
  router.onError(errorHandler as never);
  return router.request(path, init, { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const NOTEBOOK_JOB = {
  id: 'job-1', projectId: 3, datasetId: 'ds-1', baseModel: 'Qwen/Qwen3-0.6B', loraRank: 8, epochs: 1, batchSize: 2, learningRate: 0.0002,
  status: 'pending', method: 'lora', executor: 'notebook', baseArtifactId: null, outputArtifactId: null, traceId: 'a'.repeat(32), errorMessage: null,
};

beforeEach(() => {
  for (const fn of Object.values(uc)) fn.mockReset();
  uc.readTrainingJobView.mockResolvedValue({ id: 'job-1', status: 'pending' });
});

describe('POST /training', () => {
  it('regression: creation is the use case — method, executor and format pass through; 201 with the job row', async () => {
    uc.createTrainingJob.mockResolvedValue({ ok: true, jobId: 'job-1', executor: 'notebook', format: 'lora-adapter', traceId: 't' });
    const res = await send('/training', json('POST', { projectId: 3, baseModel: 'Qwen/Qwen3-0.6B', method: 'lora', executor: 'notebook', datasetId: 'ds-1' }));
    expect(res.status).toBe(201);
    expect(uc.createTrainingJob.mock.calls[0]![1]).toMatchObject({ tenantId: TENANT, projectId: 3, method: 'lora', executor: 'notebook', datasetId: 'ds-1' });
    expect(await res.json()).toEqual({ id: 'job-1', status: 'pending' });
  });

  it('answers a refused pair with 422 and its typed code', async () => {
    uc.createTrainingJob.mockResolvedValue({ ok: false, code: 'executor-disabled', reason: 'not on this release' });
    const res = await send('/training', json('POST', { projectId: 3, baseModel: 'm', executor: 'bfi-local' }));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'not on this release', code: 'executor-disabled' });
  });

  it('regression: the governance refusal is still the 403 gate body; an unknown dataset still 404', async () => {
    uc.createTrainingJob.mockResolvedValueOnce({ ok: false, code: 'dataset_use_not_permitted', reason: 'r', verdict: { allowed: false, reason: 'consent' } });
    const gated = await send('/training', json('POST', { projectId: 3, baseModel: 'm', datasetId: 'ds-1' }));
    expect(gated.status).toBe(403);
    expect(await gated.json()).toMatchObject({ code: 'dataset_use_not_permitted', error: 'consent' });
    uc.createTrainingJob.mockResolvedValueOnce({ ok: false, code: 'dataset_not_found', reason: 'Dataset not found' });
    expect((await send('/training', json('POST', { projectId: 3, baseModel: 'm', datasetId: 'nope' }))).status).toBe(404);
  });

  it('refuses an unknown method or executor at the schema', async () => {
    expect((await send('/training', json('POST', { projectId: 3, baseModel: 'm', method: 'distill' }))).status).toBe(400);
    expect((await send('/training', json('POST', { projectId: 3, baseModel: 'm', executor: 'cloud' }))).status).toBe(400);
  });
});

describe('PUT /training/:id', () => {
  it('passes the status and the measured metrics to recordTrainingUpdate (cancel included)', async () => {
    uc.recordTrainingUpdate.mockResolvedValue({ ok: true, spanEmitted: true });
    const res = await send('/training/job-1', json('PUT', { status: 'cancelled', metrics: { wallMs: 12, device: 'cpu', cancelled: true } }));
    expect(res.status).toBe(200);
    expect(uc.recordTrainingUpdate.mock.calls[0]![1]).toEqual({
      tenantId: TENANT, jobId: 'job-1', patch: { status: 'cancelled' }, metrics: { wallMs: 12, device: 'cpu', cancelled: true },
    });
  });

  it('regression: the status is the job vocabulary now; an unknown status is a 400, and r2ArtifactKey is no longer client-set', async () => {
    expect((await send('/training/job-1', json('PUT', { status: 'exploded' }))).status).toBe(400);
    uc.recordTrainingUpdate.mockResolvedValue({ ok: true, spanEmitted: false });
    await send('/training/job-1', json('PUT', { status: 'running', r2ArtifactKey: 'artifacts/evil' }));
    expect(uc.recordTrainingUpdate.mock.calls[0]![1].patch).toEqual({ status: 'running' });
  });

  it('404s a job the tenant does not own', async () => {
    uc.recordTrainingUpdate.mockResolvedValue({ ok: false, code: 'job_not_found' });
    expect((await send('/training/job-x', json('PUT', { status: 'running' }))).status).toBe(404);
  });
});

describe('POST /training/:id/artifact', () => {
  it('regression: a raw (non-multipart) body is refused — the raw R2 write is gone', async () => {
    const res = await send('/training/job-1/artifact', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array([1, 2, 3]) });
    expect(res.status).toBe(400);
    expect(uc.storeJobArtifact).not.toHaveBeenCalled();
  });

  it('stores the multipart files through storeJobArtifact and answers the artifact id', async () => {
    uc.storeJobArtifact.mockResolvedValue({ ok: true, primary: true, artifact: { id: 'art-1', r2Prefix: 'models/77/art-1', manifest: { id: 'art-1' } } });
    const form = new FormData();
    form.append('files', new File([new Uint8Array([0x31, 0x4d, 0x56, 0x45])], 'model.evermind'));
    form.append('files', new File(['{"vocab":{},"merges":[]}'], 'tokenizer.json', { type: 'application/json' }));
    const res = await send('/training/job-1/artifact', { method: 'POST', body: form });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ artifactId: 'art-1', artifact: { id: 'art-1' }, r2Key: 'models/77/art-1' });
    const input = uc.storeJobArtifact.mock.calls[0]![1];
    expect(input).toMatchObject({ tenantId: TENANT, jobId: 'job-1', createdBy: 'user-abc' });
    expect(input.files.map((f: { path: string }) => f.path)).toEqual(['model.evermind', 'tokenizer.json']);
  });

  it('answers invalid files with 400 and the trace', async () => {
    uc.storeJobArtifact.mockResolvedValue({ ok: false, code: 'invalid_files', reason: 'evermind: missing the EVM1 magic', traceId: 't' });
    const form = new FormData();
    form.append('files', new File(['x'], 'model.evermind'));
    const res = await send('/training/job-1/artifact', { method: 'POST', body: form });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'invalid_files', traceId: 't' });
  });
});

describe('GET /training/:id/notebook', () => {
  it('downloads the .ipynb, and the job log names the exports but never the token', async () => {
    uc.findForTenant.mockResolvedValue(NOTEBOOK_JOB);
    const res = await send('/training/job-1/notebook?outputs=gguf');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('attachment');
    const notebook = await res.json() as { nbformat: number };
    expect(notebook.nbformat).toBe(4);
    expect(uc.appendLog).toHaveBeenCalledWith('job-1', 'Notebook generated (exports: gguf)');
    expect(JSON.stringify(uc.appendLog.mock.calls)).not.toContain('SECRET.JOB.TOKEN');
  });

  it('generates the comparison only for an explicit optimization request on a pinned LoRA job', async () => {
    const url = '/training/job-1/notebook?optimization=1';
    uc.findForTenant.mockResolvedValue(NOTEBOOK_JOB);
    expect((await send(url)).status).toBe(409);
    uc.findForTenant.mockResolvedValue({ ...NOTEBOOK_JOB, baseModel: NOTEBOOK_JOB.baseModel + '@' + 'a'.repeat(40) });
    expect((await send(url + '&optimization=0')).status).toBe(400);
    const response = await send(url);
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('bf-compare');
    expect(body.split('SECRET.JOB.TOKEN')).toHaveLength(2);
    expect(JSON.stringify(uc.appendLog.mock.calls)).not.toContain('SECRET.JOB.TOKEN');
    expect(await (await send('/training/job-1/notebook?optimization=0')).text()).not.toContain('bf-compare');
  });

  it('refuses a job that is not a notebook job (409), and another tenant job (404)', async () => {
    uc.findForTenant.mockResolvedValueOnce({ ...NOTEBOOK_JOB, executor: 'browser-webgpu' });
    expect((await send('/training/job-1/notebook')).status).toBe(409);
    uc.findForTenant.mockResolvedValueOnce(null);
    expect((await send('/training/job-1/notebook')).status).toBe(404);
  });

  it('regression: minting the job token takes what creating the job takes — a viewer is 403, a project outside the tenant 404', async () => {
    uc.findForTenant.mockResolvedValue(NOTEBOOK_JOB);
    uc.appendLog.mockClear();
    try {
      access.role = 'viewer';
      expect((await send('/training/job-1/notebook')).status).toBe(403);
      expect((await send('/training/job-1/notebook?optimization=1')).status).toBe(403);
      access.role = 'developer';
      access.projectInTenant = false;
      expect((await send('/training/job-1/notebook')).status).toBe(404);
      expect(uc.appendLog).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
      access.projectInTenant = true;
    }
  });
});

describe('POST /training — role', () => {
  it('regression: a viewer cannot create a training job (403), the use case never runs', async () => {
    uc.createTrainingJob.mockClear();
    access.role = 'viewer';
    try {
      const res = await send('/training', json('POST', { projectId: 3, baseModel: 'Qwen/Qwen3-0.6B' }));
      expect(res.status).toBe(403);
      expect(uc.createTrainingJob).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });
});

describe('POST /training/:id/artifact and /evaluate — role', () => {
  it('regression: a viewer cannot store a job artifact or evaluate a job (403); no use case runs', async () => {
    access.role = 'viewer';
    try {
      const form = new FormData();
      form.append('files', new File([new Uint8Array([0x31, 0x4d, 0x56, 0x45])], 'model.evermind'));
      expect((await send('/training/job-1/artifact', { method: 'POST', body: form })).status).toBe(403);
      expect((await send('/training/job-1/evaluate', { method: 'POST' })).status).toBe(403);
      expect(uc.storeJobArtifact).not.toHaveBeenCalled();
      expect(uc.findForTenant).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });
});

describe('GET /training/:id/dataset', () => {
  it('serves one split side of the job dataset', async () => {
    uc.readJobDataset.mockResolvedValue({ ok: true, jsonl: '{"text":"a"}\n', datasetId: 'ds-1' });
    const res = await send('/training/job-1/dataset?split=train');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"text":"a"}\n');
    expect(uc.readJobDataset.mock.calls[0]!.slice(1)).toEqual([TENANT, 'job-1', 'train']);
  });

  it('refuses an unknown split side', async () => {
    expect((await send('/training/job-1/dataset?split=test')).status).toBe(400);
  });
});
