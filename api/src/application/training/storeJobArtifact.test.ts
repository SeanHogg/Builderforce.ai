import { describe, expect, it } from 'vitest';
import { storeJobArtifact, type StoreJobArtifactDeps } from './storeJobArtifact';
import { FakeTrainingJobs, JOB_TRACE } from './trainingFakes.testUtil';
import {
  FakeArtifactRepository,
  FakeBlobStore,
  FakeSpanSink,
  evermindBytes,
  ggufBytes,
  jsonBytes,
  loraAdapterFiles,
  safetensorsBytes,
  steppingClock,
} from '../modelArtifacts/modelArtifactFakes.testUtil';
import { FakeDatasetBlobs, FakeDatasetRepository } from '../dataset/datasetFakes.testUtil';
import { datasetManifestKey } from '../dataset/datasetLayout';

const DIGEST = 'd1'.repeat(32);
const EVERMIND_FILES = [
  { path: 'model.evermind', bytes: evermindBytes() },
  { path: 'tokenizer.json', bytes: jsonBytes({ vocab: {}, merges: [] }) },
];

async function harness() {
  const jobs = new FakeTrainingJobs();
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const spans = new FakeSpanSink();
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const datasetBlobs = new FakeDatasetBlobs();
  const key = 'datasets/3/ds-1.jsonl';
  await datasets.insert({
    id: 'ds-1', projectId: 3, name: 'd', description: null, capabilityPrompt: 'c', r2Key: key, exampleCount: 1,
    status: 'ready', classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: JOB_TRACE,
  });
  await datasetBlobs.putText(datasetManifestKey(key), JSON.stringify({ version: 1, seed: 's', evalRatio: 0.1, digest: DIGEST }), 'application/json');
  let n = 0;
  const deps: StoreJobArtifactDeps = {
    jobs,
    store: { repo, blobs, spans, clock: steppingClock(), newId: () => `art-${++n}` },
    datasets: { datasets, blobs: datasetBlobs },
  };
  return { deps, jobs, repo, spans };
}

describe('storeJobArtifact', () => {
  it('stores the browser job output through storeArtifact with the job provenance, base and trace, and sets output_artifact_id', async () => {
    const { deps, jobs } = await harness();
    jobs.seed();
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', files: EVERMIND_FILES });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.primary).toBe(true);
    expect(result.artifact).toMatchObject({ format: 'evermind', traceId: JOB_TRACE, sourceJobId: 'job-1', sourceDatasetId: 'ds-1', datasetDigest: DIGEST });
    expect(result.artifact.manifest.provenance).toEqual({ jobId: 'job-1', datasetId: 'ds-1', datasetDigest: DIGEST });
    expect(jobs.rows.get('job-1')?.outputArtifactId).toBe('art-1');
  });

  it('regression: a new artifact sets only output_artifact_id and leaves the legacy r2_artifact_key null', async () => {
    const { deps, jobs } = await harness();
    jobs.seed();
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', files: EVERMIND_FILES });
    expect(result.ok).toBe(true);
    expect(jobs.patches.at(-1)?.patch).toEqual({ outputArtifactId: 'art-1' });
    expect(jobs.patches.some((p) => 'r2ArtifactKey' in p.patch)).toBe(false);
  });

  it('emits the own_model.artifact span on the job trace', async () => {
    const { deps, jobs, spans } = await harness();
    jobs.seed();
    await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', files: EVERMIND_FILES });
    expect(spans.spans.map((s) => [s.span.kind, s.span.traceId])).toEqual([['own_model.artifact', JOB_TRACE]]);
  });

  it('preserves a required optimization comparison on a job adapter', async () => {
    const { deps, jobs } = await harness();
    jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B@rev1' });
    const { config, weights } = loraAdapterFiles();
    const adapter = await storeJobArtifact(deps, {
      tenantId: 7, jobId: 'job-1', format: 'lora-adapter', optimization: true,
      files: [{ path: 'adapter_config.json', bytes: config }, { path: 'adapter_model.safetensors', bytes: weights }],
    });
    expect(adapter.ok && adapter.artifact.manifest.provenance).toMatchObject({ jobId: 'job-1', optimization: true });
  });

  it('records a notebook job HF base, and keeps an export (GGUF) from replacing the primary output', async () => {
    const { deps, jobs } = await harness();
    jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B@rev1' });
    const adapter = await storeJobArtifact(deps, {
      tenantId: 7, jobId: 'job-1', format: 'lora-adapter',
      files: [{ path: 'adapter_config.json', bytes: loraAdapterFiles().config }, { path: 'adapter_model.safetensors', bytes: loraAdapterFiles().weights }],
    });
    expect(adapter.ok && adapter.primary).toBe(true);
    expect(adapter.ok && adapter.artifact.manifest.base).toEqual({ hfRepo: 'Qwen/Qwen3-0.6B', revision: 'rev1', fingerprint: '' });
    const gguf = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] });
    expect(gguf.ok && gguf.primary).toBe(false);
    expect(jobs.rows.get('job-1')?.outputArtifactId).toBe('art-1');
  });

  it('refuses a format the job method does not produce, writing nothing', async () => {
    const { deps, jobs, repo } = await harness();
    // A RAG index trains no weights: no artifact format is reachable from it.
    jobs.seed({ id: 'job-rag', method: 'rag-index' });
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-rag', format: 'evermind', files: EVERMIND_FILES });
    expect(result).toMatchObject({ ok: false, code: 'format_not_produced' });
    expect(repo.rows.size).toBe(0);
  });

  it('regression: the job recorded output format is its primary, not the registry default', async () => {
    const { deps, jobs } = await harness();
    jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: 'hf-bundle' });
    const bundle = await storeJobArtifact(deps, {
      tenantId: 7, jobId: 'job-1',
      files: [{ path: 'config.json', bytes: jsonBytes({ model_type: 'qwen3' }) }, { path: 'model.safetensors', bytes: safetensorsBytes() }],
    });
    expect(bundle.ok && bundle.primary).toBe(true);
    expect(bundle.ok && bundle.artifact.format).toBe('hf-bundle');
    expect(jobs.rows.get('job-1')?.outputArtifactId).toBe('art-1');
  });

  it('regression: a format the recorded output does not reach is refused (a CPT job recorded as hf-bundle stores no bare safetensors)', async () => {
    const { deps, jobs, repo } = await harness();
    jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: 'hf-bundle' });
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', format: 'safetensors', files: [{ path: 'w.safetensors', bytes: safetensorsBytes() }] });
    expect(result).toMatchObject({ ok: false, code: 'format_not_produced' });
    expect(repo.rows.size).toBe(0);
  });

  it('regression: a job row from before output_format falls back to the registry default', async () => {
    const { deps, jobs } = await harness();
    jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: null });
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', files: [{ path: 'w.safetensors', bytes: safetensorsBytes() }] });
    expect(result.ok && result.primary).toBe(true);
    expect(result.ok && result.artifact.format).toBe('safetensors');
  });

  it('is tenant-scoped: another tenant job is not found', async () => {
    const { deps, jobs } = await harness();
    jobs.seed();
    expect(await storeJobArtifact(deps, { tenantId: 8, jobId: 'job-1', files: EVERMIND_FILES })).toMatchObject({ ok: false, code: 'job_not_found' });
  });

  it('regression: invalid files are refused by the ONE validator and the job is not pointed at anything', async () => {
    const { deps, jobs } = await harness();
    jobs.seed();
    const result = await storeJobArtifact(deps, { tenantId: 7, jobId: 'job-1', files: [{ path: 'model.evermind', bytes: new Uint8Array([1, 2, 3, 4, 5]) }] });
    expect(result).toMatchObject({ ok: false, code: 'invalid_files' });
    expect(jobs.rows.get('job-1')?.outputArtifactId).toBeNull();
  });
});
