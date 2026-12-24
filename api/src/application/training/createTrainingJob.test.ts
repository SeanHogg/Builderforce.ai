import { describe, expect, it } from 'vitest';
import { TRAIN_EXECUTORS, type TrainExecutor } from '@builderforce/model-artifact';
import { createTrainingJob, type CreateTrainingJobDeps, type CreateTrainingJobInput } from './createTrainingJob';
import { FakeTrainingJobs } from './trainingFakes.testUtil';
import { FakeArtifactRepository } from '../modelArtifacts/modelArtifactFakes.testUtil';
import { seedEvalArtifact } from '../modelArtifacts/evalFixtures.testUtil';
import { FakeDatasetRepository } from '../dataset/datasetFakes.testUtil';
import type { TrainingGateVerdict } from '../finetune/trainingDatasetGate';

const DATASET_TRACE = '0123456789abcdef0123456789abcdef';

async function harness(verdict: TrainingGateVerdict = { allowed: true }, executors?: readonly TrainExecutor[]) {
  const jobs = new FakeTrainingJobs();
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'evm-base', 'evermind');
  await seedEvalArtifact(artifacts, 'gguf-base', 'gguf');
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  await datasets.insert({
    id: 'ds-1', projectId: 3, name: 'd', description: null, capabilityPrompt: 'c', r2Key: 'datasets/3/ds-1.jsonl', exampleCount: 4,
    status: 'ready', classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: DATASET_TRACE,
  });
  const gated: string[] = [];
  const deps: CreateTrainingJobDeps = {
    jobs,
    artifacts,
    datasets,
    gate: async (id) => { gated.push(id); return verdict; },
    newId: () => 'job-new',
    newTraceId: () => 'minted0000000000000000000000000a',
    ...(executors ? { executors } : {}),
  };
  return { deps, jobs, gated };
}

const base: CreateTrainingJobInput = { tenantId: 7, projectId: 3, baseModel: 'evermind-tiny' };

describe('createTrainingJob — method × format × executor', () => {
  it.each([
    ['lora', 'evermind', 'browser-webgpu'],
    ['cpt', 'evermind', 'browser-webgpu'],
    ['full', 'evermind', 'browser-webgpu'],
  ] as const)('accepts %s into %s on %s and records method + executor', async (method, format, executor) => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, { ...base, method, format });
    expect(result).toMatchObject({ ok: true, executor, format });
    expect(jobs.rows.get('job-new')).toMatchObject({ method, executor });
  });

  it('defaults to LoRA into Evermind on the browser executor (the job a pre-registry client created)', async () => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, base);
    expect(result).toMatchObject({ ok: true, executor: 'browser-webgpu', format: 'evermind' });
    expect(jobs.rows.get('job-new')).toMatchObject({ method: 'lora', loraRank: 8, epochs: 3, batchSize: 4, learningRate: 0.0002 });
  });

  it('accepts a notebook LoRA over a Hugging Face base, defaulting the format to the PEFT adapter, pinning the revision', async () => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, { ...base, executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B', baseRevision: 'abc123' });
    expect(result).toMatchObject({ ok: true, executor: 'notebook', format: 'lora-adapter' });
    expect(jobs.rows.get('job-new')?.baseModel).toBe('Qwen/Qwen3-0.6B@abc123');
  });

  it('regression: records the requested output format on the job row', async () => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, { ...base, method: 'cpt', format: 'hf-bundle', executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B' });
    expect(result).toMatchObject({ ok: true, executor: 'notebook', format: 'hf-bundle' });
    expect(jobs.rows.get('job-new')?.outputFormat).toBe('hf-bundle');
  });

  it('regression: records the registry default output format when none is requested', async () => {
    const { deps, jobs } = await harness();
    await createTrainingJob(deps, { ...base, executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B' });
    expect(jobs.rows.get('job-new')?.outputFormat).toBe('lora-adapter');
    const browser = await harness();
    await createTrainingJob(browser.deps, base);
    expect(browser.jobs.rows.get('job-new')?.outputFormat).toBe('evermind');
  });

  it('refuses an unknown output format with a typed reason, writing no job', async () => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, { ...base, format: 'zip' as never });
    expect(result).toMatchObject({ ok: false, code: 'unknown-format' });
    expect(jobs.rows.size).toBe(0);
  });

  it('refuses a method that cannot produce the format', async () => {
    const { deps, jobs } = await harness();
    expect(await createTrainingJob(deps, { ...base, method: 'lora', format: 'gguf' })).toMatchObject({ ok: false, code: 'method-cannot-produce-format' });
    expect(jobs.rows.size).toBe(0);
  });

  it('refuses rag-index: it trains no weights, so no format is produced', async () => {
    const { deps } = await harness();
    expect(await createTrainingJob(deps, { ...base, method: 'rag-index' })).toMatchObject({ ok: false, code: 'method-cannot-produce-format' });
  });

  it('refuses an executor that does not run the pair', async () => {
    const { deps } = await harness();
    const result = await createTrainingJob(deps, { ...base, executor: 'notebook', format: 'evermind', baseModel: 'Qwen/Qwen3-0.6B' });
    expect(result).toMatchObject({ ok: false, code: 'executor-unsupported' });
  });

  it('refuses the disabled bfi-local executor with a typed reason (not possible on THIS release)', async () => {
    const { deps } = await harness();
    expect(await createTrainingJob(deps, { ...base, executor: 'bfi-local', format: 'evermind' })).toMatchObject({ ok: false, code: 'executor-disabled' });
  });

  it('answers executor-disabled when the only capable executor is disabled', async () => {
    const onlyDisabled = TRAIN_EXECUTORS.map((e) => ({ ...e, enabled: e.id === 'bfi-local' ? false : e.id === 'notebook' }));
    const { deps } = await harness({ allowed: true }, onlyDisabled);
    expect(await createTrainingJob(deps, { ...base, format: 'evermind' })).toMatchObject({ ok: false, code: 'executor-disabled' });
  });

  it('refuses a notebook job without a Hugging Face repo', async () => {
    const { deps } = await harness();
    expect(await createTrainingJob(deps, { ...base, executor: 'notebook', baseModel: 'evermind-tiny' })).toMatchObject({ ok: false, code: 'base_hf_repo_required' });
  });

  it('refuses another tenant base artifact, and a base of the wrong format for the browser executor', async () => {
    const { deps } = await harness();
    expect(await createTrainingJob(deps, { ...base, baseArtifactId: 'nope' })).toMatchObject({ ok: false, code: 'base_not_found' });
    expect(await createTrainingJob(deps, { ...base, tenantId: 8, baseArtifactId: 'evm-base' })).toMatchObject({ ok: false, code: 'base_not_found' });
    expect(await createTrainingJob(deps, { ...base, baseArtifactId: 'gguf-base' })).toMatchObject({ ok: false, code: 'base_format_mismatch' });
    expect(await createTrainingJob(deps, { ...base, baseArtifactId: 'evm-base' })).toMatchObject({ ok: true });
  });
});

describe('createTrainingJob — dataset, gate and trace', () => {
  it('copies the dataset journey trace onto the job', async () => {
    const { deps, jobs } = await harness();
    const result = await createTrainingJob(deps, { ...base, datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: true, traceId: DATASET_TRACE });
    expect(jobs.rows.get('job-new')?.traceId).toBe(DATASET_TRACE);
  });

  it('mints a trace when the job has no dataset', async () => {
    const { deps } = await harness();
    expect(await createTrainingJob(deps, base)).toMatchObject({ ok: true, traceId: 'minted0000000000000000000000000a' });
  });

  it('regression: the governance gate still refuses BEFORE the job row exists', async () => {
    const verdict: TrainingGateVerdict = { allowed: false, reason: 'consent withdrawn' };
    const { deps, jobs, gated } = await harness(verdict);
    const result = await createTrainingJob(deps, { ...base, datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: false, code: 'dataset_use_not_permitted', verdict });
    expect(gated).toEqual(['ds-1']);
    expect(jobs.rows.size).toBe(0);
  });

  it('regression: another tenant dataset id is not found (never gated, never trained on)', async () => {
    const { deps, gated } = await harness();
    expect(await createTrainingJob(deps, { ...base, tenantId: 8, datasetId: 'ds-1' })).toMatchObject({ ok: false, code: 'dataset_not_found' });
    expect(gated).toEqual([]);
  });

  it('logs the job creation with its method and executor', async () => {
    const { deps, jobs } = await harness();
    await createTrainingJob(deps, { ...base, method: 'cpt' });
    expect(jobs.logs).toEqual([{ jobId: 'job-new', message: 'Training job created (cpt on browser-webgpu, writes evermind)' }]);
  });
});
