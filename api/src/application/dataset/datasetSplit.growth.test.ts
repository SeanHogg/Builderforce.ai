/**
 * What reading a dataset's held-out side costs at 100, 1 000 and 10 000 rows, counted (JSON lines parsed,
 * characters downloaded), never timed: the first read is one pass over the file, a repeat is free, and
 * the cache changes neither the answer nor who may read it, and stays bounded.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toDatasetJsonl, type DatasetRow } from '@builderforce/model-artifact';
import { FakeDatasetBlobs, FakeDatasetRepository } from './datasetFakes.testUtil';
import { datasetJsonlKey } from './datasetLayout';
import { readDatasetSplit } from './datasetSplit';
import { DatasetSplitCache, MAX_ENTRIES, MAX_ENTRY_CHARS } from './datasetSplitCache';

afterEach(() => vi.restoreAllMocks());

const rowsOf = (n: number): DatasetRow[] => Array.from({ length: n }, (_, i) => ({ instruction: `q${i}`, output: `a${i}` }));

class CountingBlobs extends FakeDatasetBlobs {
  chars = 0;
  override async getText(key: string): Promise<string | null> {
    const text = await super.getText(key);
    this.chars += text?.length ?? 0;
    return text;
  }
}

/** Tenant 7 with one ready dataset per entry of `datasets`, and one isolate's cache. */
async function isolate(datasets: Record<string, DatasetRow[]>) {
  const repo = new FakeDatasetRepository();
  repo.projectTenant.set(3, 7);
  const blobs = new CountingBlobs();
  for (const [id, rows] of Object.entries(datasets)) {
    const r2Key = datasetJsonlKey(3, id);
    await repo.insert({
      id, projectId: 3, name: id, description: null, capabilityPrompt: 'c', r2Key, exampleCount: rows.length, status: 'ready',
      classifications: null, usePolicy: null, sourceSessionId: null, sourceObjectId: null, traceId: null,
    });
    await blobs.putText(r2Key, toDatasetJsonl(rows), 'application/jsonl');
  }
  return { datasets: repo, blobs, splits: new DatasetSplitCache() };
}

/** The JSON lines parsed and characters downloaded by `run`. */
async function costOf(blobs: CountingBlobs, run: () => Promise<unknown>) {
  const parse = vi.spyOn(JSON, 'parse');
  blobs.chars = 0;
  await run();
  const cost = { linesParsed: parse.mock.calls.length, chars: blobs.chars };
  parse.mockRestore();
  return cost;
}

describe('readDatasetSplit at 100, 1 000 and 10 000 rows', () => {
  it('regression: the first read parses each row once; a repeat parses and downloads nothing', async () => {
    for (const n of [100, 1_000, 10_000]) {
      const deps = await isolate({ ds: rowsOf(n) });
      const read = () => readDatasetSplit(deps, 7, 'ds', 'eval');
      expect((await costOf(deps.blobs, read)).linesParsed).toBe(n);
      expect(await costOf(deps.blobs, async () => { await read(); await read(); })).toEqual({ linesParsed: 0, chars: 0 });
    }
  });

  it('a repeat answers exactly what an uncached read answers, side by side', async () => {
    const deps = await isolate({ ds: rowsOf(500) });
    const { splits: _splits, ...uncached } = deps;
    for (const side of ['eval', 'train', 'eval', 'train'] as const) {
      expect(await readDatasetSplit(deps, 7, 'ds', side)).toEqual(await readDatasetSplit(uncached, 7, 'ds', side));
    }
  });

  it('a cached split is still refused to another tenant, and once the dataset is not ready', async () => {
    const deps = await isolate({ ds: rowsOf(50) });
    await readDatasetSplit(deps, 7, 'ds', 'eval');
    expect(await readDatasetSplit(deps, 8, 'ds', 'eval')).toEqual({ ok: false, code: 'dataset_not_found' });
    await deps.datasets.update('ds', { status: 'error' });
    expect(await readDatasetSplit(deps, 7, 'ds', 'eval')).toEqual({ ok: false, code: 'dataset_not_ready' });
  });

  it('a missing file is not remembered: the read works once the file is there', async () => {
    const deps = await isolate({ ds: rowsOf(50) });
    const key = datasetJsonlKey(3, 'ds');
    const stored = deps.blobs.objects.get(key)!;
    deps.blobs.objects.delete(key);
    expect(await readDatasetSplit(deps, 7, 'ds', 'eval')).toEqual({ ok: false, code: 'dataset_file_missing' });
    deps.blobs.objects.set(key, stored);
    expect((await readDatasetSplit(deps, 7, 'ds', 'eval')).ok).toBe(true);
  });

  it('is bounded: the least recently read split goes, and one too large is never kept', async () => {
    const ids = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => `ds-${i}`);
    const deps = await isolate({
      ...Object.fromEntries(ids.map((id) => [id, rowsOf(20)])),
      huge: rowsOf(20).map((r) => ({ ...r, output: 'x'.repeat(MAX_ENTRY_CHARS / 10) })),
    });
    const parsedFor = async (id: string) => (await costOf(deps.blobs, () => readDatasetSplit(deps, 7, id, 'train'))).linesParsed;
    for (const id of ids) await parsedFor(id);
    expect(await parsedFor(ids[MAX_ENTRIES]!)).toBe(0);
    expect(await parsedFor(ids[0]!)).toBe(20);
    expect([await parsedFor('huge'), await parsedFor('huge')]).toEqual([20, 20]);
  });
});
