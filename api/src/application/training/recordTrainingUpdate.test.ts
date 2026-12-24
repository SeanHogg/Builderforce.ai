import { describe, expect, it } from 'vitest';
import { MISSING_METRICS_ATTRIBUTE } from '@builderforce/model-artifact';
import { recordTrainingUpdate, type RecordTrainingUpdateDeps } from './recordTrainingUpdate';
import { FakeTrainingJobs, JOB_TRACE } from './trainingFakes.testUtil';
import { FakeSpanSink } from '../modelArtifacts/modelArtifactFakes.testUtil';

const MEASURED = {
  device: 'NVIDIA RTX (webgpu)',
  steps: 42,
  epochs: 3,
  tokens: 9000,
  tokensPerSec: 1500,
  wallMs: 6000,
  peakMemoryBytes: 123456,
  finalLoss: 1.25,
};

function harness(status = 'running') {
  const jobs = new FakeTrainingJobs();
  jobs.seed({ status });
  const spans = new FakeSpanSink();
  const deps: RecordTrainingUpdateDeps = { jobs, spans, clock: () => 1_700_000_000_000 };
  return { deps, jobs, spans };
}

describe('recordTrainingUpdate — the own_model.train span', () => {
  it('emits ONE span on completion with the job keys and the measured keys, timed by the measured wall', async () => {
    const { deps, spans, jobs } = harness();
    const result = await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'completed', currentEpoch: 3 }, metrics: MEASURED });
    expect(result).toEqual({ ok: true, spanEmitted: true });
    expect(jobs.rows.get('job-1')?.status).toBe('completed');
    expect(spans.spans).toHaveLength(1);
    const { span, tenantId } = spans.spans[0]!;
    expect(tenantId).toBe(7);
    expect(span).toMatchObject({ kind: 'own_model.train', traceId: JOB_TRACE, taskId: 'job-1', durationMs: 6000 });
    expect(span.error).toBeUndefined();
    expect(span.attributes).toEqual({
      method: 'lora', executor: 'browser-webgpu', format: 'evermind', base: 'evermind-tiny', cancelled: false, ...MEASURED,
    });
  });

  it('emits the span with the error on failure', async () => {
    const { deps, spans } = harness();
    await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'failed', errorMessage: 'GPU device lost' }, metrics: { wallMs: 10 } });
    expect(spans.spans[0]!.span.error).toBe('GPU device lost');
  });

  it('emits the span on cancel with cancelled=true, listing what was not measured', async () => {
    const { deps, spans } = harness();
    await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'cancelled' }, metrics: { steps: 3, wallMs: 50, device: 'cpu' } });
    const { attributes } = spans.spans[0]!.span;
    expect(attributes.cancelled).toBe(true);
    expect(attributes.peakMemoryBytes).toBeUndefined();
    expect(String(attributes[MISSING_METRICS_ATTRIBUTE])).toContain('peakMemoryBytes');
  });

  it('keeps the job-owned keys the job, and drops keys that are not train metrics', async () => {
    const { deps, spans } = harness();
    await recordTrainingUpdate(deps, {
      tenantId: 7, jobId: 'job-1', patch: { status: 'completed' },
      metrics: { ...MEASURED, method: 'full', executor: 'notebook', cancelled: true, secret: 'x' },
    });
    const { attributes } = spans.spans[0]!.span;
    expect(attributes).toMatchObject({ method: 'lora', executor: 'browser-webgpu', cancelled: false });
    expect(attributes.secret).toBeUndefined();
  });

  it('emits nothing for a progress update, nor without metrics (a notebook posts its own span)', async () => {
    const { deps, spans } = harness();
    await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'running', currentEpoch: 1, currentLoss: 2 }, metrics: MEASURED });
    await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'completed' } });
    expect(spans.spans).toHaveLength(0);
  });

  it('regression: a repeated terminal update does not record the run twice', async () => {
    const { deps, spans } = harness('completed');
    const result = await recordTrainingUpdate(deps, { tenantId: 7, jobId: 'job-1', patch: { status: 'completed' }, metrics: MEASURED });
    expect(result).toEqual({ ok: true, spanEmitted: false });
    expect(spans.spans).toHaveLength(0);
  });

  it('regression: another tenant job is not found and nothing is written', async () => {
    const { deps, jobs } = harness();
    expect(await recordTrainingUpdate(deps, { tenantId: 8, jobId: 'job-1', patch: { status: 'failed' } })).toEqual({ ok: false, code: 'job_not_found' });
    expect(jobs.patches).toEqual([]);
  });
});
