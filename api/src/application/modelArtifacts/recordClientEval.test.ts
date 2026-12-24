import { describe, expect, it } from 'vitest';
import { recordClientEval, type RecordClientEvalDeps, type RecordClientEvalInput } from './recordClientEval';
import { artifactDigest } from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals, FakeSpanSink, steppingClock } from './modelArtifactFakes.testUtil';
import { EVAL_FILES, EVAL_SPLIT_ROWS, EVAL_TRACE, seedEvalArtifact, seedEvalDataset } from './evalFixtures.testUtil';

async function harness() {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'gguf-1', 'gguf');
  const { datasets, blobs } = await seedEvalDataset();
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const deps: RecordClientEvalDeps = { artifacts, datasets: { datasets, blobs }, evals, spans, clock: steppingClock() };
  const digest = await artifactDigest({ files: EVAL_FILES });
  const input = (over: Partial<RecordClientEvalInput['summary']> = {}, extra: Partial<RecordClientEvalInput> = {}): RecordClientEvalInput => ({
    tenantId: 7,
    artifactId: 'gguf-1',
    datasetId: 'ds-1',
    summary: { suite: 'held-out', rows: EVAL_SPLIT_ROWS.length, metrics: { exact: 0.5, rougeL: 0.75 }, scored: true, engine: 'bfi', artifactDigest: digest, ...over },
    transcriptDigest: 'f'.repeat(64),
    rowScores: EVAL_SPLIT_ROWS.map(() => 0.75),
    timing: { loadMs: 120, latencyP50Ms: 40, latencyP95Ms: 90, tokensPerSec: 31 },
    ...extra,
  });
  return { deps, artifacts, evals, spans, input };
}

describe('recordClientEval (OWN-G003)', () => {
  it('records a client eval and one own_model.eval span carrying the client timing', async () => {
    const { deps, evals, spans, input } = await harness();
    const result = await recordClientEval(deps, input());
    expect(result).toMatchObject({ ok: true, traceId: EVAL_TRACE });
    expect(evals.rows).toHaveLength(1);
    expect(evals.rows[0]).toMatchObject({ engine: 'bfi', scored: true, rows: EVAL_SPLIT_ROWS.length, metrics: { exact: 0.5, rougeL: 0.75 } });
    expect(evals.rows[0]!.metrics.rowScores).toHaveLength(EVAL_SPLIT_ROWS.length);
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span).toMatchObject({ kind: 'own_model.eval', traceId: EVAL_TRACE });
    expect(spans.spans[0]!.span.error).toBeUndefined();
    expect(spans.spans[0]!.span.attributes).toMatchObject({ engine: 'bfi', loadMs: 120, latencyP50Ms: 40, latencyP95Ms: 90, tokensPerSec: 31, rougeL: 0.75 });
  });

  it('refuses an engine that cannot run the format', async () => {
    const { deps, evals, spans, input } = await harness();
    const result = await recordClientEval(deps, input({ engine: 'onnx-web' }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
    expect(spans.spans[0]!.span.error).toMatch(/^invalid_eval/);
  });

  it.each(['safetensors', 'lora-adapter', 'hf-bundle'] as const)('regression: accepts a torch-notebook eval of a %s artifact (the notebook scores before export)', async (format) => {
    const { deps, artifacts, evals, input } = await harness();
    await seedEvalArtifact(artifacts, 'nb-1', format);
    const result = await recordClientEval(deps, input({ engine: 'torch-notebook' }, { artifactId: 'nb-1' }));
    expect(result).toMatchObject({ ok: true });
    expect(evals.rows[0]).toMatchObject({ engine: 'torch-notebook', artifactId: 'nb-1' });
  });

  it('regression: refuses a torch-notebook eval of a GGUF (its evalOn has no notebook engine)', async () => {
    const { deps, evals, input } = await harness();
    const result = await recordClientEval(deps, input({ engine: 'torch-notebook' }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(evals.rows).toHaveLength(0);
  });

  it('refuses a digest of other bytes, and a missing transcript digest', async () => {
    const { deps, input } = await harness();
    expect(await recordClientEval(deps, input({ artifactDigest: '0'.repeat(64) }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({}, { transcriptDigest: '  ' }))).toMatchObject({ ok: false, code: 'invalid_eval' });
  });

  it('regression: refuses more rows than the eval split holds (a train row cannot pad the score)', async () => {
    const { deps, input } = await harness();
    const result = await recordClientEval(deps, input({ rows: EVAL_SPLIT_ROWS.length + 1 }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_eval' });
  });

  it('regression: scored must agree with the metrics — no neutral number rides on an unscored eval', async () => {
    const { deps, input } = await harness();
    expect(await recordClientEval(deps, input({ scored: false, metrics: { rougeL: 0.5 } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ scored: true, metrics: {} }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ scored: false, rows: 0, metrics: {} }))).toMatchObject({ ok: true });
  });

  it('bounds the metrics: 0..1 for scores, any non-negative perplexity', async () => {
    const { deps, input } = await harness();
    expect(await recordClientEval(deps, input({ metrics: { rougeL: 1.2 } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ metrics: { exact: -0.1 } }))).toMatchObject({ ok: false, code: 'invalid_eval' });
    expect(await recordClientEval(deps, input({ metrics: { perplexity: 42.5 } }))).toMatchObject({ ok: true });
  });

  it('answers artifact_not_found / dataset_not_found for ids the tenant does not own', async () => {
    const { deps, input } = await harness();
    expect(await recordClientEval(deps, input({}, { tenantId: 8 }))).toMatchObject({ ok: false, code: 'artifact_not_found' });
    expect(await recordClientEval(deps, input({}, { datasetId: 'nope' }))).toMatchObject({ ok: false, code: 'dataset_not_found' });
  });

  it('regression: artifact_not_found and dataset_not_found each emit an own_model.eval span with the error', async () => {
    const { deps, evals, spans, input } = await harness();
    await recordClientEval(deps, input({}, { tenantId: 8 }));
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span).toMatchObject({ kind: 'own_model.eval' });
    expect(spans.spans[0]!.span.error).toMatch(/^artifact_not_found/);
    await recordClientEval(deps, input({}, { datasetId: 'nope' }));
    expect(spans.spans).toHaveLength(2);
    expect(spans.spans[1]!.span).toMatchObject({ kind: 'own_model.eval', traceId: EVAL_TRACE });
    expect(spans.spans[1]!.span.error).toMatch(/^dataset_not_found/);
    expect(evals.rows).toHaveLength(0);
  });

  it("regression: a client eval is stored source 'client'", async () => {
    const { deps, evals, input } = await harness();
    await recordClientEval(deps, input());
    expect(evals.rows[0]!.source).toBe('client');
  });
});
