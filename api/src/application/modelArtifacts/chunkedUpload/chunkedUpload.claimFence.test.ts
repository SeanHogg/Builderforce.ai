/**
 * A holder whose stale claim another caller RETOOK is fenced out (final review L1): before this, the
 * original holder could still delete the session or register the artifact from under the new one.
 * The claim is re-checked before a file is completed (`holdsClaim`) and every drop deletes only
 * under the caller's claim (`delete(id, claimedAt)`), so the loser stops with `upload_completing`
 * and touches no file, no session and no registration. The SQL is proven on PGlite
 * (`infrastructure/modelArtifacts/uploadSessionDbRepository.pglite.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { ggufBytes } from '../modelArtifactFakes.testUtil';
import { initUpload } from './initUpload';
import { uploadPart } from './uploadPart';
import { completeUpload } from './completeUpload';
import { abortUpload, dropSession } from './abortUpload';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';

const USER = { tenantId: 7, jobId: null } as const;
const SIZE = 2048;
const NOW = new Date('2026-12-24T01:00:00Z');
/** The retaking caller's stamp: an hour later, after the first claim went stale. */
const LATER = new Date(NOW.getTime() + 60 * 60 * 1000);

async function opened(h: ReturnType<typeof chunkedHarness>) {
  const o = await initUpload(h.deps, { ...USER, createdBy: 'user-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: SIZE }], traceId: 'c'.repeat(32) });
  if (!o.ok) throw new Error(o.reason);
  const bytes = new Uint8Array(SIZE);
  bytes.set(ggufBytes('qwen3'));
  expect((await uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(bytes) })).ok).toBe(true);
  return o;
}

/** Another caller retakes the upload's claim (as the SQL lets it once the first claim is stale). */
const retake = (h: ReturnType<typeof chunkedHarness>, uploadId: string) => {
  h.sessions.rows.get(uploadId)!.completingAt = LATER;
};

describe('a retaken stale claim fences out its original holder (L1)', () => {
  it('regression: a complete whose claim was retaken mid-flight does not register, complete a file, abort or delete', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const list = h.sessions.listParts.bind(h.sessions);
    h.sessions.listParts = async (id) => {
      retake(h, id);
      return list(id);
    };

    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.repo.rows.size).toBe(0);
    expect(h.multipart.completed).toEqual([]);
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    // The new holder's claim is untouched (not deleted, not released).
    expect(h.sessions.rows.get(o.uploadId)!.completingAt).toEqual(LATER);
  });

  it('regression: a terminal failure after the claim was retaken does not drop the new holder\'s session or abort its files', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const complete = h.multipart.complete.bind(h.multipart);
    h.multipart.complete = async (...args) => {
      retake(h, o.uploadId);
      h.multipart.failComplete = new Error('r2 down');
      return complete(...args);
    };

    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.repo.rows.size).toBe(0);
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    expect(h.sessions.rows.get(o.uploadId)!.completingAt).toEqual(LATER);
  });

  it('regression: an abort whose claim was retaken before its drop answers upload_completing and drops nothing', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const claim = h.sessions.claimComplete.bind(h.sessions);
    h.sessions.claimComplete = async (...args) => {
      const at = await claim(...args);
      retake(h, o.uploadId);
      return at;
    };

    expect(await abortUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
  });

  it('regression: dropSession under a claim that is no longer the row\'s is false and touches nothing', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const session = (await h.sessions.findForTenant(7, o.uploadId))!;
    await h.sessions.claimComplete(7, o.uploadId, new Date(0), NOW);
    retake(h, o.uploadId);
    expect(await dropSession(h.deps, session, NOW)).toBe(false);
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    // The holder of the CURRENT claim drops it.
    expect(await dropSession(h.deps, session, LATER)).toBe(true);
    expect(h.sessions.rows.has(o.uploadId)).toBe(false);
    expect(h.multipart.aborted).toHaveLength(1);
  });

  it('a complete that keeps its claim still registers and drops the session (unchanged)', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: true });
    expect(h.repo.rows.size).toBe(1);
    expect(h.sessions.rows.has(o.uploadId)).toBe(false);
  });
});
