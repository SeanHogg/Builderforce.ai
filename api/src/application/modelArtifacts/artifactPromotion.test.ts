import { describe, expect, it, vi } from 'vitest';
import { promotedArtifactIds } from './artifactPromotion';
import { evalPairKey } from './modelEvalRepository';

/**
 * A scored eval with held-out row scores (the gate needs only a scored candidate when there is no
 * incumbent). The single-artifact `artifactPromoted` is gone: every reader batches; its cases
 * (scored → promoted, absent / unscored → not, no dataset → no read) are the ones below.
 */
const scored = { scored: true, metrics: { rowScores: [0.9, 0.8] } };

describe('promotedArtifactIds', () => {
  it('answers every artifact with ONE latestForMany read, by the same gate', async () => {
    const answers = new Map<string, unknown>([
      [evalPairKey({ artifactId: 'a', datasetId: 'd1' }), scored],
      [evalPairKey({ artifactId: 'b', datasetId: 'd2' }), { scored: false, metrics: {} }],
    ]);
    const evals = { latestForMany: vi.fn(async () => answers as never) };
    const ids = await promotedArtifactIds(evals, 7, [
      { id: 'a', datasetId: 'd1' },
      { id: 'b', datasetId: 'd2' },
      { id: 'c', datasetId: 'd3' },
      { id: 'n', datasetId: null },
    ]);
    expect([...ids]).toEqual(['a']);
    expect(evals.latestForMany).toHaveBeenCalledTimes(1);
    expect(evals.latestForMany).toHaveBeenCalledWith(7, [
      { artifactId: 'a', datasetId: 'd1' },
      { artifactId: 'b', datasetId: 'd2' },
      { artifactId: 'c', datasetId: 'd3' },
    ]);
  });

  it('no artifact with a dataset: no read at all', async () => {
    const evals = { latestForMany: vi.fn() };
    expect((await promotedArtifactIds(evals, 7, [{ id: 'n', datasetId: null }])).size).toBe(0);
    expect(evals.latestForMany).not.toHaveBeenCalled();
  });
});
