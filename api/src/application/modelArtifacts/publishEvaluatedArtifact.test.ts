import { describe, expect, it } from 'vitest';
import { publishEvaluatedArtifact, readPublicationGate, type PublishEvaluatedArtifactDeps, type PublishEvaluatedArtifactInput } from './publishEvaluatedArtifact';
import type { CloudEvalEngine } from './evalServeAdapters';
import { FakeArtifactRepository, FakeBlobStore, FakeModelEvals, FakeSpanSink, FakeTenantModels, evermindBytes, steppingClock } from './modelArtifactFakes.testUtil';
import { EVAL_TRACE, seedEvalDataset } from './evalFixtures.testUtil';

async function harness(opts: { failLoad?: boolean; perplexity?: number } = {}) {
  const repo = new FakeArtifactRepository();
  const blobs = new FakeBlobStore();
  const models = new FakeTenantModels();
  const evals = new FakeModelEvals();
  const spans = new FakeSpanSink();
  const clock = steppingClock();
  const { datasets, blobs: datasetBlobs } = await seedEvalDataset();
  const engine: CloudEvalEngine = {
    async load() {
      if (opts.failLoad) throw new Error('cannot load');
      return {
        async generate(prompt) { return { text: prompt.replace('question', 'answer'), completionTokens: 2 }; },
        async perplexity() { return opts.perplexity ?? 8; },
      };
    },
  };
  let n = 0;
  const deps: PublishEvaluatedArtifactDeps = {
    store: { repo, blobs, spans, clock, newId: () => `art-${++n}` },
    evaluate: { artifacts: repo, datasets: { datasets, blobs: datasetBlobs }, evals, engines: { 'evermind-cloud': engine }, spans, clock },
    evals,
    register: { artifacts: repo, models, spans, clock },
  };
  const input = (over: Partial<PublishEvaluatedArtifactInput> = {}): PublishEvaluatedArtifactInput => ({
    tenantId: 7, createdBy: 'u1', name: 'Support Bot', format: 'evermind',
    files: [{ path: 'model.evermind', bytes: evermindBytes(), contentType: 'application/octet-stream' }],
    architecture: 'text', datasetId: 'ds-1', gate: readPublicationGate(undefined), ...over,
  });
  return { deps, input, repo, models, evals, spans };
}

describe('publishEvaluatedArtifact (Studio publish gate)', () => {
  it('stores on the dataset trace, scores the held-out split, and registers with the promotion verdict', async () => {
    const { deps, input, repo, models, spans } = await harness();
    const result = await publishEvaluatedArtifact(deps, input());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evaluation.status).toBe('scored');
    expect(result.promotion.promote).toBe(true);
    const artifact = [...repo.rows.values()][0]!;
    expect(artifact).toMatchObject({ traceId: EVAL_TRACE, sourceDatasetId: 'ds-1' });
    expect([...models.rows.values()][0]).toMatchObject({ name: 'Support Bot', artifactId: artifact.id });
    const register = spans.spans.find((s) => s.span.kind === 'own_model.register')!.span;
    expect(register.attributes.promotionPassed).toBe(true);
    expect(spans.spans.map((s) => s.span.traceId).every((t) => t === EVAL_TRACE)).toBe(true);
  });

  it('regression: refuses an unknown dataset before anything is stored', async () => {
    const { deps, input, repo } = await harness();
    expect(await publishEvaluatedArtifact(deps, input({ datasetId: 'nope' }))).toMatchObject({ ok: false, code: 'dataset_not_found' });
    expect(repo.rows.size).toBe(0);
  });

  it('regression: an artifact the engine cannot load is refused and discarded — never published unscored', async () => {
    const { deps, input, repo, models } = await harness({ failLoad: true });
    const result = await publishEvaluatedArtifact(deps, input());
    expect(result).toMatchObject({ ok: false, code: 'not_scored' });
    expect(repo.rows.size).toBe(0);
    expect(models.rows.size).toBe(0);
  });

  it('refuses and discards a model below the caller gate', async () => {
    const { deps, input, repo } = await harness({ perplexity: 500 });
    const result = await publishEvaluatedArtifact(deps, input({ gate: readPublicationGate({ maxPerplexity: 100 }) }));
    expect(result).toMatchObject({ ok: false, code: 'below_gate' });
    expect(repo.rows.size).toBe(0);
  });

  it('refuses bytes that are not an Evermind package', async () => {
    const { deps, input } = await harness();
    const result = await publishEvaluatedArtifact(deps, input({ files: [{ path: 'model.evermind', bytes: new Uint8Array([1, 2, 3, 4, 5]), contentType: 'application/octet-stream' }] }));
    expect(result).toMatchObject({ ok: false, code: 'invalid_artifact' });
  });
});

describe('readPublicationGate', () => {
  it('defaults each bound to no bound and ignores non-finite values', () => {
    expect(readPublicationGate(null)).toEqual({ maxPerplexity: Number.POSITIVE_INFINITY, minRougeL: 0 });
    expect(readPublicationGate({ maxPerplexity: 'x', minRougeL: Number.NaN })).toEqual({ maxPerplexity: Number.POSITIVE_INFINITY, minRougeL: 0 });
    expect(readPublicationGate({ maxPerplexity: 50, minRougeL: 0.3 })).toEqual({ maxPerplexity: 50, minRougeL: 0.3 });
  });
});
