import { describe, expect, it } from 'vitest';
import type { ArtifactFormat } from '@builderforce/model-artifact';
import { evaluateArtifact, rowPrompt, type EvaluateArtifactDeps } from './evaluateArtifact';
import type { CloudEvalEngine } from './evalServeAdapters';
import { artifactDigest } from './evalFixtures.testUtil';
import { FakeArtifactRepository, FakeModelEvals, FakeSpanSink, steppingClock } from './modelArtifactFakes.testUtil';
import { EVAL_DATASET_ROWS as rows, EVAL_FILES, EVAL_RATIO, EVAL_SEED, EVAL_SPLIT_ROWS as evalRows, EVAL_TRACE as TRACE, TRAIN_SPLIT_ROWS, seedEvalArtifact, seedEvalDataset } from './evalFixtures.testUtil';

async function harness(format: ArtifactFormat = 'evermind') {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'art-1', format);
  const { datasets, blobs } = await seedEvalDataset();

  const prompts: string[] = [];
  const state = { loads: 0, failLoad: false, failGenerate: false, echo: true };
  const engine: CloudEvalEngine = {
    async load() {
      state.loads += 1;
      if (state.failLoad) throw new Error('invalid .evermind artifact');
      return {
        async generate(prompt) {
          prompts.push(prompt);
          if (state.failGenerate) throw new Error('generation crashed');
          // Echo the expected answer for "question N" so the metrics are exact.
          const n = prompt.replace('question ', '');
          return { text: state.echo ? `answer ${n}` : 'something else', completionTokens: 2 };
        },
        async perplexity() { return state.failGenerate ? null : 12.5; },
      };
    },
  };
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const deps: EvaluateArtifactDeps = {
    artifacts, datasets: { datasets, blobs }, evals, engines: { 'evermind-cloud': engine }, spans, clock: steppingClock(),
  };
  return { deps, evals, spans, prompts, state, artifacts };
}

describe('evaluateArtifact (OWN-G003)', () => {
  it('loads the artifact and scores every held-out row on the deterministic metrics', async () => {
    const { deps, evals } = await harness();
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result.ok && result.status).toBe('scored');
    if (!result.ok || result.status === 'needs-client-eval') return;
    expect(result.summary).toMatchObject({ suite: 'held-out', rows: evalRows.length, scored: true, engine: 'evermind-cloud', metrics: { exact: 1, rougeL: 1, perplexity: 12.5 } });
    expect(result.summary.artifactDigest).toBe(await artifactDigest({ files: EVAL_FILES }));
    expect(evals.rows).toHaveLength(1);
    expect(evals.rows[0]).toMatchObject({ artifactId: 'art-1', datasetId: 'ds-1', traceId: TRACE, scored: true });
    expect(evals.rows[0]!.metrics.rowScores).toHaveLength(evalRows.length);
    expect(evals.rows[0]!.transcriptDigest).toMatch(/^[0-9a-f]{64}$/);
  });

  it('regression: uses ONLY the eval split — no train row is ever asked', async () => {
    const { deps, prompts } = await harness();
    expect(evalRows.length).toBeGreaterThan(0);
    expect(evalRows.length).toBeLessThan(rows.length);
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(prompts).toEqual(evalRows.map(rowPrompt));
    const trainPrompts = TRAIN_SPLIT_ROWS.map(rowPrompt);
    expect(prompts.some((p) => trainPrompts.includes(p))).toBe(false);
  });

  it('regression: refuses to score an artifact it could not load — nothing is recorded', async () => {
    const { deps, evals, state, spans } = await harness();
    state.failLoad = true;
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: false, code: 'load_failed' });
    expect(evals.rows).toHaveLength(0);
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^load_failed/);
  });

  it('regression: when no row can be scored the result is scored:false with no metrics — never a neutral 0.5', async () => {
    const { deps, evals, state } = await harness();
    state.failGenerate = true;
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result.ok && result.status).toBe('not-scored');
    if (!result.ok || result.status === 'needs-client-eval') return;
    expect(result.summary.scored).toBe(false);
    expect(result.summary.metrics.exact).toBeUndefined();
    expect(result.summary.metrics.rougeL).toBeUndefined();
    expect(JSON.stringify(evals.rows[0]!.metrics)).not.toContain('0.5');
  });

  it('scores a wrong answer low, not neutral', async () => {
    const { deps, state } = await harness();
    state.echo = false;
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    if (!result.ok || result.status === 'needs-client-eval') throw new Error('expected a cloud eval');
    expect(result.summary.metrics).toMatchObject({ exact: 0, rougeL: 0 });
  });

  it('answers needs-client-eval for a format only a client engine runs, without loading anything', async () => {
    const { deps, state, evals } = await harness('gguf');
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: true, status: 'needs-client-eval', engine: 'bfi', evalRows: evalRows.length });
    expect(state.loads).toBe(0);
    expect(evals.rows).toHaveLength(0);
  });

  it('needs-client-eval names the dataset\'s actual split seed and ratio, so a custom split is re-derived client-side', async () => {
    const { deps } = await harness('gguf');
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: true, status: 'needs-client-eval', seed: EVAL_SEED, evalRatio: EVAL_RATIO });
  });

  it('refuses an unknown artifact, another tenant, and an unknown dataset', async () => {
    const { deps } = await harness();
    expect(await evaluateArtifact(deps, { tenantId: 7, artifactId: 'nope', datasetId: 'ds-1' })).toMatchObject({ ok: false, code: 'artifact_not_found' });
    expect(await evaluateArtifact(deps, { tenantId: 8, artifactId: 'art-1', datasetId: 'ds-1' })).toMatchObject({ ok: false, code: 'artifact_not_found' });
    expect(await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'nope' })).toMatchObject({ ok: false, code: 'dataset_not_found' });
  });

  it('records the judge only when asked and bound', async () => {
    const { deps } = await harness();
    const judged = await evaluateArtifact({ ...deps, judge: { judge: async () => 0.8 } }, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1', judge: true });
    const unasked = await evaluateArtifact({ ...deps, judge: { judge: async () => 0.8 } }, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(judged.ok && judged.status === 'scored' && judged.summary.metrics.judge).toBe(0.8);
    expect(unasked.ok && unasked.status === 'scored' && unasked.summary.metrics.judge).toBeUndefined();
  });
});

describe('evaluateArtifact — own_model.eval span (§4a)', () => {
  it('regression: emits ONE span on the artifact trace with every required metric and the metric values', async () => {
    const { deps, spans } = await harness();
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(spans.spans).toHaveLength(1);
    const { span } = spans.spans[0]!;
    expect(span.kind).toBe('own_model.eval');
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.attributes.missingMetrics).toBeUndefined();
    expect(span.attributes).toMatchObject({ engine: 'evermind-cloud', rows: evalRows.length, scored: true, exact: 1, rougeL: 1 });
    expect(Number(span.attributes.loadMs)).toBeGreaterThan(0);
    expect(Number(span.attributes.latencyP95Ms)).toBeGreaterThanOrEqual(Number(span.attributes.latencyP50Ms));
    expect(Number(span.attributes.tokensPerSec)).toBeGreaterThan(0);
  });

  it('regression: a failed persist still emits the span with error set', async () => {
    const { deps, evals, spans } = await harness();
    evals.failInsert = new Error('db down');
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: false, code: 'eval_failed' });
    expect(spans.spans[0]!.span.error).toMatch(/^eval_failed/);
  });

  it('regression: every early refusal emits ONE span with its code (artifact, dataset, engine)', async () => {
    const { deps, spans } = await harness();
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'nope', datasetId: 'ds-1' });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.kind).toBe('own_model.eval');
    expect(spans.spans[0]!.span.error).toMatch(/^artifact_not_found/);

    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'nope' });
    expect(spans.spans).toHaveLength(2);
    expect(spans.spans[1]!.span.traceId).toBe(TRACE);
    expect(spans.spans[1]!.span.error).toMatch(/^dataset_not_found/);

    const result = await evaluateArtifact({ ...deps, engines: {} }, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(result).toMatchObject({ ok: false, code: 'no_engine' });
    expect(spans.spans).toHaveLength(3);
    expect(spans.spans[2]!.span.error).toMatch(/^no_engine/);
    expect(spans.spans[2]!.span.attributes).toMatchObject({ engine: 'evermind-cloud' });
  });

  it('regression: needs-client-eval is not a failure — no span until the client posts its eval', async () => {
    const { deps, spans } = await harness('gguf');
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(spans.spans).toHaveLength(0);
  });

  it("regression: a server eval is stored source 'server'", async () => {
    const { deps, evals } = await harness();
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-1' });
    expect(evals.rows[0]!.source).toBe('server');
  });
});
