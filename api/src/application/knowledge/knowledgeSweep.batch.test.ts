import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const { reportCaughtError, deleteLegacySources, dropMarkers } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  deleteLegacySources: vi.fn(async (rootId: string, _ids: string[]) => {
    if (rootId === 'bad') throw new Error('r2 down');
  }),
  dropMarkers: vi.fn(async (_done: unknown[]) => undefined),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError, reportedFallback: (fallback: unknown) => () => fallback }));
vi.mock('./knowledgeLedger', () => ({
  rowsOf: (r: { rows: unknown[] }) => r.rows,
  drizzleLedger: () => ({
    lock: async () => undefined,
    sources: {
      markers: async () => [
        { rootId: 'bad', sourceId: 's1' },
        { rootId: 'good', sourceId: 's2' },
        { rootId: 'good', sourceId: 's3' },
      ],
      dropMarkers,
    },
  }),
}));
vi.mock('./sync/knowledgeSyncBlobs', () => ({
  r2KnowledgeSync: () => ({ sweepStaged: async () => undefined, deleteLegacySources }),
}));

import { sweepKnowledgeStorage } from './knowledgeSweep';

describe('sweepKnowledgeStorage removed-source retry', () => {
  it('regression: a root whose legacy delete throws is reported as a warning and its marker kept, the other roots are dropped', async () => {
    let first = true;
    const db = {
      execute: async () => { if (first) { first = false; return { rows: [{ tenant_id: 1, project_id: 2 }] }; } return { rows: [] }; },
      transaction: async (work: (t: unknown) => Promise<unknown>) => work({ execute: async () => ({ rows: [], rowCount: 0 }) }),
    } as unknown as Db;
    const bucket = { get: async () => null, put: async () => undefined, list: async () => ({ objects: [], truncated: false }) } as unknown as R2Bucket;
    await sweepKnowledgeStorage({ UPLOADS: bucket }, db, Date.UTC(2026, 10, 7));
    expect(deleteLegacySources).toHaveBeenCalledTimes(2);
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'deleteLegacySources', level: 'warning', context: { rootId: 'bad' } });
    expect(dropMarkers).toHaveBeenCalledWith([{ rootId: 'good', sourceId: 's2' }, { rootId: 'good', sourceId: 's3' }]);
  });
});
