import { describe, expect, it } from 'vitest';
import { parseCorpusJsonl, parseDatasetJsonl, splitOf } from '@builderforce/model-artifact';
import { buildDataset, type BuildDatasetDeps } from './buildDataset';
import { datasetManifestKey } from './datasetLayout';
import { FakeDatasetBlobs, FakeDatasetRepository, fakeSourcePorts, storedFact, type FakeSourceState } from './datasetFakes.testUtil';
import { FakeSpanSink, steppingClock } from '../modelArtifacts/modelArtifactFakes.testUtil';

const TRACE = '0123456789abcdef0123456789abcdef';

function harness(state: Partial<FakeSourceState> = {}) {
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  const blobs = new FakeDatasetBlobs();
  const spans = new FakeSpanSink();
  const { ports, state: sourceState } = fakeSourcePorts(state);
  const deps: BuildDatasetDeps = {
    datasets, blobs, sources: ports, spans,
    newId: () => 'ds-1', newTraceId: () => TRACE, clock: steppingClock(),
  };
  return { deps, datasets, blobs, spans, sourceState };
}

const knowledge: Partial<FakeSourceState> = {
  scopes: [{ rootId: 'docs', title: 'Handbook' }],
  facts: {
    docs: [
      storedFact('claim:a', 'Refunds are issued within 14 days.', 'policies/refunds.md'),
      storedFact('ent:docs:Billing', 'Billing runs on the first of each month.', 'policies/billing.md'),
      storedFact('claim:empty', '   ', 'policies/empty.md'),
    ],
  },
};

describe('buildDataset — knowledge-pack (OWN-G002)', () => {
  it('turns the project facts into Q/A rows, stores JSONL + manifest, and records a ready row', async () => {
    const { deps, datasets, blobs } = harness(knowledge);
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = datasets.rows.get('ds-1')!;
    expect(row).toMatchObject({ status: 'ready', exampleCount: 2, r2Key: 'datasets/3/ds-1.jsonl', traceId: TRACE, name: 'Project knowledge' });
    const parsed = parseDatasetJsonl(blobs.objects.get('datasets/3/ds-1.jsonl')!.text);
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      { instruction: 'What does the Handbook knowledge say about policies/refunds.md?', output: 'Refunds are issued within 14 days.', group: 'docs::policies/refunds.md' },
      { instruction: 'What does the Handbook knowledge say about Billing?', output: 'Billing runs on the first of each month.', group: 'docs::policies/billing.md' },
    ]);
    const manifest = JSON.parse(blobs.objects.get(datasetManifestKey('datasets/3/ds-1.jsonl'))!.text);
    expect(manifest).toMatchObject({ version: 1, datasetId: 'ds-1', source: 'knowledge-pack', shape: 'instruction', rows: 2, seed: 'ds-1', evalRatio: 0.1, traceId: TRACE });
    expect(manifest.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(result.manifest).toEqual(manifest);
  });

  it('writes CorpusRow text for a corpus method (cpt)', async () => {
    const { deps, blobs } = harness(knowledge);
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack', method: 'cpt' });
    expect(result.ok && result.manifest.shape).toBe('corpus');
    const parsed = parseCorpusJsonl(blobs.objects.get('datasets/3/ds-1.jsonl')!.text);
    expect(parsed.rows.map((r) => r.text)).toEqual(['Refunds are issued within 14 days.', 'Billing runs on the first of each month.']);
  });

  it('records the split it built with: trainRows + evalRows add up and match splitOf', async () => {
    const facts = Array.from({ length: 40 }, (_, i) => storedFact(`claim:${i}`, `fact number ${i}`, `doc-${i}.md`));
    const { deps, blobs } = harness({ scopes: [{ rootId: 'docs', title: 'Docs' }], facts: { docs: facts } });
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack', evalRatio: 0.25, seed: 'fixed' });
    if (!result.ok) throw new Error(result.error);
    const rows = parseDatasetJsonl(blobs.objects.get('datasets/3/ds-1.jsonl')!.text).rows;
    const evalRows = rows.filter((r) => splitOf(r, 'fixed', 0.25) === 'eval').length;
    expect(result.manifest).toMatchObject({ rows: 40, evalRows, trainRows: 40 - evalRows, seed: 'fixed', evalRatio: 0.25 });
  });

  it('refuses an unknown root id without writing anything', async () => {
    const { deps, datasets, blobs } = harness(knowledge);
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack', options: { rootIds: ['nope'] } });
    expect(result).toMatchObject({ ok: false, code: 'invalid_options' });
    expect(datasets.rows.size).toBe(0);
    expect(blobs.objects.size).toBe(0);
  });
});

describe('buildDataset — run-traces', () => {
  it('converts the SFT export to DatasetRow grouped by run', async () => {
    const { deps, blobs, sourceState } = harness({
      sft: [
        { runId: 'r1', prompt: 'fix the bug', completion: 'patched', meta: { model: 'm', actionType: 'code', score: 0.9 } },
        { prompt: 'no run', completion: 'ok', meta: { model: 'm', actionType: 'code', score: 0.8 } },
      ],
    });
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'run-traces', options: { actionType: 'code', minScore: 0.8 } });
    expect(result.ok).toBe(true);
    expect(sourceState.sftFilters[0]).toMatchObject({ actionType: 'code', minScore: 0.8 });
    expect(parseDatasetJsonl(blobs.objects.get('datasets/3/ds-1.jsonl')!.text).rows).toEqual([
      { instruction: 'fix the bug', output: 'patched', group: 'r1' },
      { instruction: 'no run', output: 'ok' },
    ]);
  });
});

describe('buildDataset — own_model.dataset span (§4a)', () => {
  it('regression: emits ONE span with every required metric on success', async () => {
    const { deps, spans } = harness(knowledge);
    await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack' });
    expect(spans.spans).toHaveLength(1);
    const { span, tenantId } = spans.spans[0]!;
    expect(tenantId).toBe(7);
    expect(span.kind).toBe('own_model.dataset');
    expect(span.traceId).toBe(TRACE);
    expect(span.error).toBeUndefined();
    expect(span.attributes).toMatchObject({ source: 'knowledge-pack', sourceItems: 3, rows: 2 });
    expect(span.attributes.missingMetrics).toBeUndefined();
    expect(Number(span.attributes.trainRows) + Number(span.attributes.evalRows)).toBe(2);
    expect(Number(span.attributes.bytes)).toBeGreaterThan(0);
    expect(Number(span.attributes.rowsPerSec)).toBeGreaterThan(0);
  });

  it('regression: emits its span with error set when the source has nothing', async () => {
    const { deps, spans } = harness({ scopes: [], facts: {} });
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack' });
    expect(result).toMatchObject({ ok: false, code: 'empty' });
    expect(spans.spans).toHaveLength(1);
    expect(spans.spans[0]!.span.error).toMatch(/^empty:/);
  });

  it('regression: an unknown source is refused, with its span', async () => {
    const { deps, spans } = harness();
    expect(await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'nope' })).toMatchObject({ ok: false, code: 'unknown_source' });
    expect(spans.spans[0]!.span.error).toMatch(/^unknown_source/);
  });

  it('regression: a storage failure is reported as storage_failed with its span, and no row is written', async () => {
    const { deps, blobs, datasets, spans } = harness(knowledge);
    blobs.failPut = true;
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'knowledge-pack' });
    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(datasets.rows.size).toBe(0);
    expect(spans.spans[0]!.span.error).toMatch(/^storage_failed/);
  });
});

describe('buildDataset — a reserving source (generate)', () => {
  it('inserts the row as generating first, then marks it ready', async () => {
    const { deps, datasets } = harness({ generated: { ok: true, examples: [{ instruction: 'q', input: '', output: 'a' }] } });
    const statuses: string[] = [];
    const result = await buildDataset(
      deps,
      { tenantId: 7, projectId: 3, source: 'generate', name: 'Gen', options: { capabilityPrompt: 'answer billing questions', exampleCount: 5 } },
      { onStatus: (m) => statuses.push(m) },
    );
    expect(result.ok).toBe(true);
    expect(statuses).toEqual(['Generating 5 examples']);
    expect(datasets.rows.get('ds-1')).toMatchObject({ status: 'ready', exampleCount: 1, capabilityPrompt: 'answer billing questions', name: 'Gen' });
  });

  it('regression: marks the reserved row error when generation fails, and says why', async () => {
    const { deps, datasets } = harness({ generated: { ok: false, error: 'OPENROUTER_API_KEY not configured' } });
    const result = await buildDataset(deps, { tenantId: 7, projectId: 3, source: 'generate', name: 'Gen', options: { capabilityPrompt: 'x' } });
    expect(result).toMatchObject({ ok: false, code: 'source_failed', error: 'OPENROUTER_API_KEY not configured', datasetId: 'ds-1' });
    expect(datasets.rows.get('ds-1')!.status).toBe('error');
  });
});
