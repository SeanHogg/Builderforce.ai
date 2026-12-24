import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { datasetViewById, datasetViewsForProject } from './datasetView';

const VIEW = { id: 'ds-1', project_id: 3, name: 'n', trace_id: 'abc' };

describe('datasetView', () => {
  it('datasetViewById answers the wire view, or null when absent', async () => {
    const db = fakeDb([[VIEW], []]);
    expect(await datasetViewById(db as never, 'ds-1')).toEqual(VIEW);
    expect(await datasetViewById(db as never, 'nope')).toBeNull();
    const projection = db.calls[0]!.args[0] as Record<string, unknown>;
    expect(Object.keys(projection)).toEqual(expect.arrayContaining(['id', 'project_id', 'r2_key', 'use_policy', 'trace_id', 'created_at']));
  });

  it('datasetViewsForProject reads one project newest-first, capped', async () => {
    const db = fakeDb([[VIEW]]);
    expect(await datasetViewsForProject(db as never, 3, 50)).toEqual([VIEW]);
    expect(db.calls[0]!.chain).toEqual(['from', 'where', 'orderBy', 'limit']);
  });
});
