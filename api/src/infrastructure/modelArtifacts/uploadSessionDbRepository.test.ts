import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { UploadSessionDbRepository, sessionTraceFallback } from './uploadSessionDbRepository';

const UPLOAD = '00000000-0000-4000-8000-000000000001';

describe('UploadSessionDbRepository', () => {
  it('regression: listParts never selects or returns header bytes', async () => {
    const db = fakeDb([[{ uploadId: UPLOAD, filePath: 'model.gguf', partNumber: 1, etag: 'e', sha256: 'a'.repeat(64), bytes: '10' }]]);
    const parts = await new UploadSessionDbRepository(db as never).listParts(UPLOAD, 7);
    expect(parts).toEqual([{ uploadId: UPLOAD, path: 'model.gguf', partNumber: 1, etag: 'e', sha256: 'a'.repeat(64), bytes: 10 }]);
    const projection = db.calls[0]!.args[0] as Record<string, unknown>;
    expect(Object.keys(projection)).not.toContain('headerB64');
  });

  it('readHeader reads ONE file\'s part-1 header', async () => {
    const db = fakeDb([[{ headerB64: btoa('GGUF') }], []]);
    const repo = new UploadSessionDbRepository(db as never);
    expect(new TextDecoder().decode((await repo.readHeader(UPLOAD, 'model.gguf', 7))!)).toBe('GGUF');
    expect(await repo.readHeader(UPLOAD, 'other.bin', 7)).toBeNull();
    expect(Object.keys(db.calls[0]!.args[0] as object)).toEqual(['headerB64']);
    expect(db.calls[0]!.chain).toEqual(['from', 'innerJoin', 'where', 'limit']);
  });

  it('a non-uuid upload id is never claimable, and touches no row', async () => {
    const db = fakeDb([]);
    expect(await new UploadSessionDbRepository(db as never).claimComplete(7, 'nope', new Date(), new Date())).toBeNull();
    expect(db.calls).toHaveLength(0);
  });

  it('sessionTraceFallback is the upload id as one 32-hex trace', () => {
    expect(sessionTraceFallback(UPLOAD)).toBe('00000000000040008000000000000001');
    expect(sessionTraceFallback(UPLOAD)).toMatch(/^[0-9a-f]{32}$/);
  });
});
