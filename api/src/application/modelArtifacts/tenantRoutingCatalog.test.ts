import { describe, expect, it, vi } from 'vitest';
import { promotedRoutingRows } from './tenantRoutingCatalog';
import { evalPairKey, type EvalPair, type ModelEvalRecord } from './modelEvalRepository';

/**
 * Routing eligibility (`promotedRoutingRows`): a registered model routes only when it opts
 * into a role AND its artifact passes the SAME promotion gate a publish runs, on its own
 * source dataset. A flag in params alone never makes a model routable.
 */
const SCORED = { scored: true, metrics: { rowScores: [0.9] } } as unknown as ModelEvalRecord;

/** A batched eval reader answering `latest` for every pair asked (or nothing). */
function evalsAnswering(latest: Pick<ModelEvalRecord, 'scored' | 'metrics'> | null) {
  return {
    latestForMany: vi.fn(async (_tenantId: number, pairs: readonly EvalPair[]) =>
      new Map(latest ? pairs.map((p) => [evalPairKey(p), latest as ModelEvalRecord] as const) : [])),
  };
}

const candidate = (over: { id?: string; roles?: unknown; datasetId?: string | null; format?: string } = {}) => ({
  slug: `support-${over.id ?? 'art1'}`,
  params: { roles: over.roles ?? ['code'] },
  datasetId: over.datasetId === undefined ? 'ds1' : over.datasetId,
  artifact: { id: over.id ?? 'art1', format: over.format ?? 'evermind', r2Prefix: `models/7/${over.id ?? 'art1'}`, traceId: null },
});

describe('promotedRoutingRows', () => {
  it('regression: a role-opted model whose artifact passes the gate becomes a row', async () => {
    const evals = evalsAnswering(SCORED);
    const rows = await promotedRoutingRows(7, [candidate()], evals);
    expect(rows.map((r) => r.model)).toEqual(['evermind/models/7/art1']);
    expect(evals.latestForMany).toHaveBeenCalledWith(7, [{ artifactId: 'art1', datasetId: 'ds1' }]);
  });

  it('regression: a model that fails the gate never routes, even with roles set', async () => {
    expect(await promotedRoutingRows(7, [candidate()], evalsAnswering(null))).toEqual([]);
    expect(await promotedRoutingRows(7, [candidate()], evalsAnswering({ scored: false, metrics: {} }))).toEqual([]);
  });

  it('no role or no source dataset: skipped without an eval read', async () => {
    const evals = evalsAnswering(SCORED);
    expect(await promotedRoutingRows(7, [candidate({ roles: [] }), candidate({ datasetId: null })], evals)).toEqual([]);
    expect(evals.latestForMany).not.toHaveBeenCalled();
  });

  it('a promoted artifact of a format that runs nowhere is not a row', async () => {
    expect(await promotedRoutingRows(7, [candidate({ format: 'safetensors' })], evalsAnswering(SCORED))).toEqual([]);
  });

  it('regression: a page of candidates is ONE batched eval read, not one per row (no N+1)', async () => {
    const evals = evalsAnswering(SCORED);
    const rows = await promotedRoutingRows(7, [candidate({ id: 'a1' }), candidate({ id: 'a2', datasetId: 'ds2' }), candidate({ id: 'a3' })], evals);
    expect(rows).toHaveLength(3);
    expect(evals.latestForMany).toHaveBeenCalledTimes(1);
    expect(evals.latestForMany.mock.calls[0]![1]).toHaveLength(3);
  });
});
