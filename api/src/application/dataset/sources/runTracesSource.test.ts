import { describe, expect, it } from 'vitest';
import { runTracesFilter, runTracesSource } from './runTracesSource';
import { sftToDatasetRows } from '../trainingDataset';
import { fakeSourcePorts } from '../datasetFakes.testUtil';

describe('run-traces source', () => {
  it('sftToDatasetRows: prompt → instruction, completion → output, run → group', () => {
    expect(sftToDatasetRows([
      { runId: 'r1', prompt: 'p', completion: 'c', meta: { model: 'm', actionType: 'code', score: 1 } },
      { prompt: 'p2', completion: 'c2', meta: { model: 'm', actionType: 'code', score: 1 } },
    ])).toEqual([
      { instruction: 'p', output: 'c', group: 'r1' },
      { instruction: 'p2', output: 'c2' },
    ]);
  });

  it('passes only well-typed filter options through', () => {
    expect(runTracesFilter({ actionType: ' code ', minScore: 0.9, requireMerged: true, requireCiGreen: 'yes', limit: 'many' })).toEqual({
      actionType: 'code', minScore: 0.9, requireMerged: true, requireCiGreen: false, limit: undefined,
    });
  });

  it('refuses when no trace matches', async () => {
    const out = await runTracesSource.collect({ tenantId: 7, projectId: 3, name: null, method: 'lora', options: {} }, fakeSourcePorts().ports);
    expect(out).toMatchObject({ ok: false, code: 'empty' });
  });
});
