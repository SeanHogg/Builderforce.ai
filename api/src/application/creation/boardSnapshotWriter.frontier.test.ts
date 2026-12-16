import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { keepsRowFrontier, writtenPreview } from '../../../test/previewFrontierSql';
import type { Db } from '../../infrastructure/database/connection';
import { writeBoardSnapshot } from './boardSnapshotWriter';

const SESSION = '22222222-2222-4222-8222-222222222222';
const OBJECT = '11111111-1111-4111-8111-111111111111';
const objectRow = { id: OBJECT, kind: 'note', resourceType: null, resourceId: null, resourceRevision: null, canvasData: { x: 1 }, content: { title: 'A' } };

describe('writeBoardSnapshot — the board frontier', () => {
  it('regression: rebuilding the card face after synced edits keeps the row\'s frontier in the statement itself', async () => {
    const db = fakeDb([[{ revision: 6, viewport: { x: 0, y: 0, zoom: 1 } }], [objectRow], [], [], []]);
    await writeBoardSnapshot(db as unknown as Db, 7, SESSION);
    const preview = (db.calls.find((call) => call.kind === 'update')?.payload as { preview: unknown }).preview;
    expect(writtenPreview(preview)).toMatchObject({ objectCount: 1 });
    expect(keepsRowFrontier(preview)).toBe(true);
  });
});
