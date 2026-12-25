/**
 * A Teach recording's rows stay on ONE side of the split: the `group` the client sends survives the import, the JSONL and
 * the split every later reader recomputes. A group that breaks the rule is refused, never dropped.
 */
import { describe, expect, it } from 'vitest';
import { splitOf } from '@builderforce/model-artifact';
import { buildDataset } from '../buildDataset';
import { FakeDatasetBlobs, FakeDatasetRepository, fakeSourcePorts } from '../datasetFakes.testUtil';
import { DATASET_GROUP_MAX, readDatasetGroup } from '../datasetGroup';
import { readDatasetSplit } from '../datasetSplit';
import { importedRows } from './canvasImportSource';

const RECORDINGS = 40;
const examples = Array.from({ length: RECORDINGS * 5 }, (_, i) => ({ instruction: `step ${i}`, input: 'app', output: `do ${i}`, group: `rec-${i % RECORDINGS}` }));
const row = { instruction: 'q', input: '', output: 'a' };

function stores() {
  const datasets = new FakeDatasetRepository();
  datasets.projectTenant.set(3, 7);
  return { datasets, blobs: new FakeDatasetBlobs() };
}
const build = ({ datasets, blobs }: ReturnType<typeof stores>, rows: unknown[], method: 'lora' | 'cpt' = 'lora') =>
  buildDataset({ datasets, blobs, sources: fakeSourcePorts().ports, newId: () => 'ds-1' }, {
    tenantId: 7, projectId: 3, source: 'canvas-import', method, evalRatio: 0.3, options: { examples: rows },
  });

describe('canvas-import keeps the group of a row', () => {
  it('regression: carries a string group; absent, null and blank are no group', () => {
    expect(importedRows([{ ...row, group: 'rec-1' }])).toStrictEqual([{ ...row, group: 'rec-1' }]);
    expect(importedRows([{ ...row, group: ' ' }, { ...row, group: null }, row])).toStrictEqual([row, row, row]);
  });

  it.each([
    ['a number', 7, 'group must be a string'],
    ['too long', 'g'.repeat(DATASET_GROUP_MAX + 1), `group must be at most ${DATASET_GROUP_MAX} characters`],
  ])('regression: a build with a malformed group (%s) is refused, naming the row, and stores nothing', async (_what, group, reason) => {
    const s = stores();
    // Row 0 is not usable and is skipped: the refusal still names the row by the place the caller gave it.
    expect(await build(s, [{ instruction: 'no output', group }, row, { ...row, group }])).toMatchObject({ ok: false, code: 'invalid_group', error: `examples.2: ${reason}` });
    expect(s.datasets.rows.size).toBe(0);
    expect(s.blobs.objects.size).toBe(0);
  });

  it('a group of exactly the limit is kept', () => {
    const group = 'g'.repeat(DATASET_GROUP_MAX);
    expect(readDatasetGroup(group)).toEqual({ ok: true, group });
  });

  it.each(['lora', 'cpt'] as const)('regression: no recording has rows on both sides of a %s dataset', async (method) => {
    const s = stores();
    const built = await build(s, examples, method);
    if (!built.ok) throw new Error(built.error);
    const groupsOn = async (side: 'train' | 'eval') => {
      const split = await readDatasetSplit(s, 7, 'ds-1', side);
      if (!split.ok) throw new Error(split.code);
      return [...split.rows, ...split.corpus].map((r) => r.group);
    };
    const [train, held] = [await groupsOn('train'), await groupsOn('eval')];
    expect(train.length + held.length).toBe(examples.length);
    expect(held.length).toBe(built.manifest.evalRows);
    expect(new Set([...train, ...held]).size).toBe(RECORDINGS);
    expect(new Set(train).size).toBeGreaterThan(0);
    expect(new Set(held).size).toBeGreaterThan(0);
    expect([...new Set(held)].filter((g) => train.includes(g))).toEqual([]);
  });

  it('the same rows without their group do straddle (so the proof above can fail)', () => {
    const sides = new Map<string, Set<string>>();
    for (const { group, ...ungrouped } of examples) sides.set(group, (sides.get(group) ?? new Set()).add(splitOf(ungrouped, 'ds-1', 0.3)));
    expect([...sides.values()].some((s) => s.size === 2)).toBe(true);
  });
});
