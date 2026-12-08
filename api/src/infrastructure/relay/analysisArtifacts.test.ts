import { describe, expect, it, vi } from 'vitest';
import { loadPriorArtifacts, upsertFailedArtifact, upsertPlaceholderArtifact } from './analysisArtifacts';
import { ARTIFACT_TITLES, type AnalysisHost, type Cursor } from './analysisRunnerTypes';

const cursor = { runId: 'run-1', tenantId: 9, projectId: 4, segmentId: null } as Cursor;

/** A drizzle-shaped fake that records the row an insert upserts and answers selects with `rows`. */
function hostWith(rows: unknown[] = []) {
  const inserted: Record<string, unknown>[] = [];
  const onConflictDoUpdate = vi.fn(async () => undefined);
  const db = {
    insert: () => ({ values: (row: Record<string, unknown>) => { inserted.push(row); return { onConflictDoUpdate }; } }),
    select: () => ({ from: () => ({ where: async () => rows }) }),
  };
  return { host: { db, env: {}, reportError: vi.fn() } as unknown as AnalysisHost, inserted, onConflictDoUpdate };
}

describe('upsertPlaceholderArtifact', () => {
  it('writes a titled, model-less, zero-token row with the given status and body', async () => {
    const { host, inserted, onConflictDoUpdate } = hostWith();

    await upsertPlaceholderArtifact(host, cursor, 'business', 'skipped', '_upgrade_');

    expect(inserted[0]).toMatchObject({
      runId: 'run-1', tenantId: 9, projectId: 4, kind: 'business', title: ARTIFACT_TITLES.business,
      bodyMd: '_upgrade_', dataJson: '{}', model: null, tokens: 0, status: 'skipped',
    });
    expect(onConflictDoUpdate).toHaveBeenCalledOnce();
  });
});

describe('upsertFailedArtifact', () => {
  it('records the failure message in the body and as JSON data', async () => {
    const { host, inserted } = hostWith();

    await upsertFailedArtifact(host, cursor, 'diagnostic', 'vendor 503');

    expect(inserted[0]).toMatchObject({
      kind: 'diagnostic', status: 'failed',
      bodyMd: '_This section could not be generated: vendor 503_',
      dataJson: JSON.stringify({ error: 'vendor 503' }),
    });
  });
});

describe('loadPriorArtifacts', () => {
  it('returns only the complete artifacts, keyed by kind', async () => {
    const { host } = hostWith([
      { kind: 'diagnostic', dataJson: '{"summary":"x"}', status: 'complete' },
      { kind: 'business', dataJson: null, status: 'failed' },
      { kind: 'principles', dataJson: null, status: 'complete' },
    ]);

    const priors = await loadPriorArtifacts(host, { runId: 'run-1', tenantId: 1 });

    expect(Object.keys(priors).sort()).toEqual(['diagnostic', 'principles']);
    expect(priors.diagnostic?.dataJson).toBe('{"summary":"x"}');
    expect(priors.principles?.dataJson).toBe('{}');
  });
});
