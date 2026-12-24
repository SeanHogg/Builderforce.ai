import { describe, expect, it } from 'vitest';
import { splitOf, toCorpusJsonl, type CorpusRow } from '@builderforce/model-artifact';
import { evaluateArtifact, type EvaluateArtifactDeps } from './evaluateArtifact';
import { recordClientEval } from './recordClientEval';
import { artifactDigest } from './evalFixtures.testUtil';
import type { CloudEvalEngine } from './evalServeAdapters';
import { FakeArtifactRepository, FakeModelEvals, FakeSpanSink, steppingClock } from './modelArtifactFakes.testUtil';
import { EVAL_RATIO, EVAL_SEED, EVAL_TRACE, seedEvalArtifact } from './evalFixtures.testUtil';
import { FakeDatasetBlobs, FakeDatasetRepository } from '../dataset/datasetFakes.testUtil';
import { datasetManifestKey } from '../dataset/datasetLayout';

/** 40 corpus rows; `text N` has perplexity N + 2 on the fake engine. */
const CORPUS: CorpusRow[] = Array.from({ length: 40 }, (_, i) => ({ text: `text ${i}` }));
const EVAL_CORPUS = CORPUS.filter((r) => splitOf(r, EVAL_SEED, EVAL_RATIO) === 'eval');

async function harness(opts: { perplexity?: boolean } = {}) {
  const artifacts = new FakeArtifactRepository();
  await seedEvalArtifact(artifacts, 'art-1');
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new FakeDatasetBlobs();
  const key = 'datasets/3/ds-c.jsonl';
  await datasets.insert({
    id: 'ds-c', projectId: 3, name: 'corpus', description: null, capabilityPrompt: 'c', r2Key: key, exampleCount: CORPUS.length,
    status: 'ready', classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: EVAL_TRACE,
  });
  await blobs.putText(key, toCorpusJsonl(CORPUS), 'application/jsonl');
  await blobs.putText(datasetManifestKey(key), JSON.stringify({ version: 1, shape: 'corpus', seed: EVAL_SEED, evalRatio: EVAL_RATIO }), 'application/json');

  const generated: string[] = [];
  const scoredTexts: string[] = [];
  const engine: CloudEvalEngine = {
    async load() {
      return {
        async generate(prompt) {
          generated.push(prompt);
          return { text: '', completionTokens: 0 };
        },
        ...(opts.perplexity === false
          ? {}
          : {
              async perplexity(corpus: string) {
                scoredTexts.push(corpus);
                return Number(corpus.replace('text ', '')) + 2;
              },
            }),
      };
    },
  };
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const deps: EvaluateArtifactDeps = { artifacts, datasets: { datasets, blobs }, evals, engines: { 'evermind-cloud': engine }, spans, clock: steppingClock() };
  return { deps, evals, spans, generated, scoredTexts, artifacts };
}

describe('evaluateArtifact on a CPT (corpus) dataset', () => {
  it('regression: a corpus-shaped eval split is scored by perplexity instead of answering dataset_empty', async () => {
    const { deps, evals, generated, scoredTexts } = await harness();
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-c' });
    expect(result.ok && result.status).toBe('scored');
    if (!result.ok || result.status === 'needs-client-eval') return;
    const expected = Math.exp(EVAL_CORPUS.reduce((n, r) => n + Math.log(Number(r.text.replace('text ', '')) + 2), 0) / EVAL_CORPUS.length);
    expect(result.summary.rows).toBe(EVAL_CORPUS.length);
    expect(result.summary.metrics.perplexity).toBeCloseTo(expected, 3);
    expect(result.summary.metrics.exact).toBeUndefined();
    // Only held-out corpus rows are scored, and nothing is generated for a corpus.
    expect(scoredTexts).toEqual(EVAL_CORPUS.map((r) => r.text));
    expect(generated).toEqual([]);
    expect(evals.rows).toHaveLength(1);
  });

  it('emits the own_model.eval span with the perplexity value and per-row latencies', async () => {
    const { deps, spans } = await harness();
    await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-c' });
    expect(spans.spans).toHaveLength(1);
    const { attributes } = spans.spans[0]!.span;
    expect(attributes.scored).toBe(true);
    expect(attributes.rows).toBe(EVAL_CORPUS.length);
    expect(Number(attributes.latencyP50Ms)).toBeGreaterThan(0);
    expect(typeof attributes.perplexity).toBe('number');
  });

  it('records scored:false (never a stand-in) when the engine exposes no token losses', async () => {
    const { deps } = await harness({ perplexity: false });
    const result = await evaluateArtifact(deps, { tenantId: 7, artifactId: 'art-1', datasetId: 'ds-c' });
    expect(result.ok && result.status).toBe('not-scored');
    if (!result.ok || result.status === 'needs-client-eval') return;
    expect(result.summary.metrics).toEqual({});
  });

  it('regression: a client eval of a corpus dataset is bounded by the corpus eval split, not refused as empty', async () => {
    const { deps, artifacts } = await harness();
    const artifact = await artifacts.findById(7, 'art-1');
    const result = await recordClientEval(
      { artifacts: deps.artifacts, datasets: deps.datasets, evals: deps.evals as FakeModelEvals, spans: new FakeSpanSink() },
      {
        tenantId: 7,
        artifactId: 'art-1',
        datasetId: 'ds-c',
        summary: { suite: 'held-out', rows: EVAL_CORPUS.length, metrics: { perplexity: 9.5 }, scored: true, engine: 'evermind-cloud', artifactDigest: await artifactDigest(artifact!.manifest) },
        transcriptDigest: 'abc',
      },
    );
    expect(result.ok).toBe(true);
  });
});
