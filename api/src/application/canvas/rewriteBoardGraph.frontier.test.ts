import { describe, expect, it, vi } from 'vitest';

vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: async () => undefined, creationSessionRoomName: () => 'room' }));

import { fakeDb } from '../../../test/fakeDb';
import { keepsRowFrontier, renderedPreview, writtenPreview } from '../../../test/previewFrontierSql';
import { rewriteBoardGraph } from './rewriteBoardGraph';

const SESSION = '22222222-2222-4222-8222-222222222222';
const env = { SESSION_ROOM: undefined } as never;
const viewport = { x: 0, y: 0, zoom: 1 };

describe('rewriteBoardGraph: the board frontier', () => {
  it('regression: a server graph rewrite keeps the frontier the ROW holds at write time, never one it read', async () => {
    // Even if a stale frontier were on the row this writer read, it is never written back from here.
    const db = fakeDb([[{ id: SESSION, revision: 3, viewport, preview: { frontier: 'make', objectCount: 0 } }], [], []]);
    const raw = Object.assign(db, { batch: async () => [] });
    const outcome = await rewriteBoardGraph(raw as never, env, {
      sessionId: SESSION,
      tenantId: 7,
      actor: { type: 'agent', ref: 'minutes', userId: null },
      eventType: 'canvas.project_placed',
      operation: 'test',
      edit: () => ({ graph: { objects: [{ id: 'a', kind: 'idea', content: { title: 'x' } }], connections: [] }, result: 1 }),
    });
    expect(outcome).toMatchObject({ status: 'written', revision: 4 });
    const preview = (db.calls.find((call) => call.kind === 'update' && (call.payload as { preview?: unknown } | undefined)?.preview)!.payload as { preview: unknown }).preview;
    expect(writtenPreview(preview)).toMatchObject({ objectCount: 1 });
    expect(keepsRowFrontier(preview)).toBe(true);
    expect(JSON.stringify(renderedPreview(preview).params)).not.toContain('make');
  });
});
