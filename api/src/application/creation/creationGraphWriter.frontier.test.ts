import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { keepsRowFrontier, renderedPreview, writtenPreview } from '../../../test/previewFrontierSql';
import type { Db } from '../../infrastructure/database/connection';
import { buildPreview, creationGraphStatements } from './creationGraphWriter';

const SESSION = '22222222-2222-4222-8222-222222222222';
const objects = [{ id: 'a', kind: 'idea', content: { title: 'Dog walking' } }];

describe('the graph writer and the board frontier', () => {
  it('regression: buildPreview(objects) has no frontier — the server never derives one', () => {
    expect(buildPreview(objects)).not.toHaveProperty('frontier');
    expect(buildPreview(objects)).toMatchObject({ objectCount: 1, kinds: ['idea'] });
  });

  it('regression: the session update keeps the row\'s own frontier in SQL and carries no frontier param', () => {
    const db = fakeDb();
    creationGraphStatements(db as unknown as Db, {
      sessionId: SESSION, tenantId: 7, objects, connections: [], revision: 3,
      actorType: 'user', actorRef: 'user-1', authorUserId: 'user-1', eventType: 'graph.replaced', eventPayload: {},
      idempotencyKey: 'k', viewport: { x: 0, y: 0, zoom: 1 },
    });
    const bump = db.calls.find((call) => call.kind === 'update' && (call.payload as { preview?: unknown } | undefined)?.preview);
    const preview = (bump!.payload as { preview: unknown }).preview;
    expect(keepsRowFrontier(preview)).toBe(true);
    expect(writtenPreview(preview)).not.toHaveProperty('frontier');
    expect(renderedPreview(preview).params.some((param) => typeof param === 'string' && /"frontier"/.test(param))).toBe(false);
  });
});
