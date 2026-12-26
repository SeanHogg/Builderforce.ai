/**
 * The part writer's fence against REAL Postgres (PGlite): `renewPart` answers only to the slot's current
 * writer in its own tenant with no live claim on the upload, restarts the reservation in the same
 * statement, and so keeps a superseded writer's bytes out of R2 (H4).
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { claimStaleBefore } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadPolicy';
import { partBody } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadFakes.testUtil';
import { completeUpload } from '../../application/modelArtifacts/chunkedUpload/completeUpload';
import { uploadPart } from '../../application/modelArtifacts/chunkedUpload/uploadPart';
import { ggufBytes } from '../../application/modelArtifacts/modelArtifactFakes.testUtil';
import { ownModelDatabase, uploadedOver } from './ownModelDatabase.testUtil';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

// Reservations are stamped by the database's now(), so the cutoff comes from the same clock.
const NOW = new Date();
const CUTOFF = claimStaleBefore(NOW);
const A = '00000000-0000-4000-8000-0000000000aa';
const B = '00000000-0000-4000-8000-0000000000bb';
const DATA = ggufBytes('qwen3');

let pg: PGlite;
let db: Db;
beforeAll(async () => { ({ pg, db } = await ownModelDatabase()); });
afterAll(() => pg.close());
beforeEach(() => pg.exec('DELETE FROM model_artifact_uploads; DELETE FROM model_artifacts;'));

const opened = () => uploadedOver(db, NOW, 'gguf', [{ path: 'model.gguf', data: DATA }]);
const writer = (uploadId: string, writerId: string, tenantId = 7) => ({ tenantId, uploadId, path: 'model.gguf', partNumber: 1, writerId });
const ageReservation = () => pg.exec(`UPDATE model_artifact_upload_parts SET created_at = now() - interval '1 hour'`);

describe('UploadSessionDbRepository.renewPart (SQL)', () => {
  it('regression: only the current writer, in its tenant, renews; and a renewed reservation is no longer stale', async () => {
    const u = await opened();
    const id = u.opened.uploadId;
    expect(await u.sessions.reservePart(writer(id, A), CUTOFF)).toBe(true);
    await ageReservation();
    expect(await u.sessions.renewPart(writer(id, B), CUTOFF)).toBe(false);
    expect(await u.sessions.renewPart(writer(id, A, 8), CUTOFF)).toBe(false);
    expect(await u.sessions.renewPart({ ...writer(id, A), partNumber: 2 }, CUTOFF)).toBe(false);
    expect(await u.sessions.renewPart(writer('nope', A), CUTOFF)).toBe(false);
    expect(await u.sessions.renewPart(writer(id, A), CUTOFF)).toBe(true);
    expect(await u.sessions.reservePart(writer(id, B), CUTOFF)).toBe(false);
  });

  it('regression: a writer that was taken over never renews, before or after its successor commits', async () => {
    const u = await opened();
    const id = u.opened.uploadId;
    await u.sessions.reservePart(writer(id, A), CUTOFF);
    await ageReservation();
    expect(await u.sessions.reservePart(writer(id, B), CUTOFF)).toBe(true);
    expect(await u.sessions.renewPart(writer(id, A), CUTOFF)).toBe(false);
    expect(await u.sessions.putPart({ ...writer(id, B), etag: 'b', sha256: 'b'.repeat(64), bytes: 1, header: null }, CUTOFF)).toBe(true);
    expect(await u.sessions.renewPart(writer(id, A), CUTOFF)).toBe(false);
    await u.sessions.abandonPart(writer(id, A));
    expect((await u.sessions.listParts(id, 7)).map((p) => p.etag)).toEqual(['b']);
  });

  it('regression: a live claim on the upload refuses the renewal, a stale one does not', async () => {
    const u = await opened();
    const id = u.opened.uploadId;
    await u.sessions.reservePart(writer(id, A), CUTOFF);
    const claim = (await u.sessions.claimComplete(7, id, CUTOFF, NOW))!;
    expect(await u.sessions.renewPart(writer(id, A), CUTOFF)).toBe(false);
    await u.sessions.releaseClaim(id, claim, 7);
    await u.sessions.claimComplete(7, id, CUTOFF, new Date(CUTOFF.getTime() - 1000));
    expect(await u.sessions.renewPart(writer(id, A), CUTOFF)).toBe(true);
  });

  it('regression: a slow writer taken over mid-body stores nothing, and its successor\'s part completes', async () => {
    const u = await opened();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const slow = new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(DATA.slice(0, -1)); } });
    const inStore = vi.spyOn(u.multipart, 'uploadPart');
    const send = (body: ReadableStream<Uint8Array>) => uploadPart(u.deps, { ...u.ask, path: 'model.gguf', partNumber: 1, body, bytes: DATA.byteLength });
    const a = send(slow);
    await vi.waitFor(() => expect(inStore).toHaveBeenCalledTimes(1));
    await ageReservation();
    const b = await send(partBody(DATA).body);
    if (!b.ok) throw new Error(b.reason);
    controller.enqueue(DATA.slice(-1));
    controller.close();
    expect(await a).toMatchObject({ ok: false, code: 'upload_completing' });
    expect((await u.sessions.listParts(u.opened.uploadId, 7)).map((p) => p.etag)).toEqual([b.etag]);
    expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: true });
  });
});
