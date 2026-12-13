import { describe, expect, it, vi } from 'vitest';
import { ctx, dbOf, event, mapping, stores } from './__fixtures__/importerHarness';
import { defineSyncImporter } from './defineSyncImporter';

const outcome = (status: string) => async () => ({ status }) as never;
const routes = () => ({ create: vi.fn(outcome('c')), update: vi.fn(outcome('u')), remove: vi.fn(outcome('d')) });

describe('defineSyncImporter', () => {
  it('routes each operation to its route with the call, the looked-up mapping and the extras', async () => {
    const r = routes();
    const importer = defineSyncImporter<[string]>('chat', r);
    const found = mapping({ serverId: '9' });
    const tx = dbOf();
    for (const operation of ['create', 'import', 'update', 'delete'] as const) {
      await importer(event({ entityType: 'chat', operation, payload: {}, baseVersion: 1 }), ctx(), stores(found), tx, 'extra');
    }
    expect(r.create).toHaveBeenCalledTimes(2);
    expect(r.update).toHaveBeenCalledWith(expect.objectContaining({ tx, stores: expect.anything() }), found, 'extra');
    expect(r.remove).toHaveBeenCalledWith(expect.objectContaining({ event: expect.anything(), ctx: expect.anything() }), found, 'extra');
  });

  it('refuses another entity type, an unknown operation and a bad prelude without calling a route', async () => {
    const r = routes();
    const importer = defineSyncImporter('chat', r);
    expect(await importer(event({ entityType: 'ticket', operation: 'create', payload: {} }), ctx(), stores(null), dbOf()))
      .toEqual({ status: 'rejected', detail: 'entity_type_rejected' });
    expect(await importer(event({ entityType: 'chat', operation: 'bogus' as never, payload: {} }), ctx(), stores(null), dbOf()))
      .toEqual({ status: 'rejected', detail: 'operation_unsupported' });
    expect(await importer(event({ entityType: 'chat', operation: 'create', payload: {}, schemaVersion: 0 }), ctx(), stores(null), dbOf()))
      .toEqual({ status: 'rejected', detail: 'schema_version_unsupported' });
    expect(r.create).not.toHaveBeenCalled();
  });
});
