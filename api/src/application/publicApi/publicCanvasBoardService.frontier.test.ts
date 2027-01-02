import { describe, expect, it, vi } from 'vitest';

vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: async () => undefined, creationSessionRoomName: () => 'room' }));
vi.mock('../seams/webhookService', () => ({ emitWebhookEvent: async () => undefined }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  bumpPublicCanvasVersion: async () => undefined,
  bumpCacheVersionSafe: async () => undefined,
  getCacheVersion: async () => 0,
  getOrSetCached: async (_k: unknown, _t: unknown, load: () => unknown) => load(),
  publicCanvasVersionKey: () => 'k',
}));

import { fakeDb } from '../../../test/fakeDb';
import { keepsRowFrontier, renderedPreview, writtenPreview } from '../../../test/previewFrontierSql';
import { commitPublicBoardGraph, type PublicBoardRow } from './publicCanvasBoardService';

const SESSION = '22222222-2222-4222-8222-222222222222';

describe('commitPublicBoardGraph: the board frontier', () => {
  it('regression: a public API write keeps the row\'s frontier in the statement, never the one on the board it was handed', async () => {
    const db = fakeDb();
    const raw = Object.assign(db, { batch: async () => [] });
    const board = { id: SESSION, tenantId: 7, segmentId: null, canvasRevision: 3, viewport: { x: 0, y: 0, zoom: 1 }, preview: { frontier: 'make', objectCount: 0 } } as unknown as PublicBoardRow;
    const revision = await commitPublicBoardGraph(
      raw as never,
      {} as never,
      () => undefined,
      board,
      { keyId: 'k1', tenantId: 7 },
      [{ id: 'a', kind: 'idea', content: { title: 'x' } }],
      [],
      { type: 'canvas.item.created' as never, objectId: 'a', data: {} },
      null,
    );
    expect(revision).toBe(4);
    const preview = (db.calls.find((call) => call.kind === 'update' && (call.payload as { preview?: unknown } | undefined)?.preview)!.payload as { preview: unknown }).preview;
    expect(writtenPreview(preview)).toMatchObject({ objectCount: 1 });
    expect(keepsRowFrontier(preview)).toBe(true);
    expect(JSON.stringify(renderedPreview(preview).params)).not.toContain('make');
  });
});
