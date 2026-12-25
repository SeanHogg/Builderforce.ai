/**
 * The ONE claim, taken by every step that ends a chunked upload (complete, abort, the stale sweep),
 * the part insert that tests it atomically, the release that only clears its own claim, and R2's
 * retryable `InvalidPart` at complete. The SQL itself is proven on PGlite
 * (`infrastructure/modelArtifacts/uploadSessionDbRepository.pglite.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { ggufBytes } from '../modelArtifactFakes.testUtil';
import { initUpload, type InitUploadInput } from './initUpload';
import { uploadPart } from './uploadPart';
import { completeUpload } from './completeUpload';
import { abortUpload, sweepStaleUploads } from './abortUpload';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { STALE_UPLOAD_MS, claimStaleBefore, isInvalidPartError } from './chunkedUploadPolicy';

const USER = { tenantId: 7, jobId: null } as const;
const SIZE = 2048;
const NOW = new Date('2026-12-24T01:00:00Z');

function gguf(): Uint8Array {
  const bytes = new Uint8Array(SIZE);
  bytes.set(ggufBytes('qwen3'));
  return bytes;
}

function initInput(over: Partial<InitUploadInput> = {}): InitUploadInput {
  return { ...USER, createdBy: 'user-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: SIZE }], traceId: 'c'.repeat(32), ...over };
}

async function opened(h: ReturnType<typeof chunkedHarness>, withPart = true) {
  const o = await initUpload(h.deps, initInput());
  if (!o.ok) throw new Error(o.reason);
  if (withPart) expect((await uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) })).ok).toBe(true);
  return o;
}

/** The error R2's binding throws when a listed part is not the stored one. */
const invalidPart = () => new Error('completeMultipartUpload: One or more of the specified parts could not be found. (10025)');

describe('abort takes the claim', () => {
  it('regression: an abort racing a complete — exactly one wins, and the loser touches nothing', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const [aborted, completed] = await Promise.all([
      abortUpload(h.deps, { ...USER, uploadId: o.uploadId }),
      completeUpload(h.deps, { ...USER, uploadId: o.uploadId }),
    ]);
    expect([aborted.ok, completed.ok].filter(Boolean)).toHaveLength(1);
    if (completed.ok) {
      // The complete won: its bytes stay and nothing was aborted under it.
      expect(aborted).toMatchObject({ ok: false, code: 'upload_completing' });
      expect(h.multipart.aborted).toEqual([]);
      expect(h.blobs.objects.has(o.files[0]!.key)).toBe(true);
    } else {
      // The abort won: the complete registered nothing.
      expect(completed).toMatchObject({ ok: false, code: 'upload_completing' });
      expect(h.repo.rows.size).toBe(0);
    }
  });

  it('regression: an abort claims with the injected clock before it drops the session', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.sessions.now = new Date('2030-01-01T00:00:00Z');
    expect(await abortUpload(h.deps, { ...USER, uploadId: o.uploadId })).toEqual({ ok: true });
    expect(h.sessions.claims).toEqual([{ id: o.uploadId, at: NOW }]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(false);
  });
});

describe('the stale sweep takes the claim', () => {
  it('regression: a candidate a complete claimed after listStale read it is skipped, not dropped', async () => {
    const h = chunkedHarness(NOW);
    h.sessions.createdAt = new Date(NOW.getTime() - STALE_UPLOAD_MS - 60_000);
    const o = await opened(h, false);
    const list = h.sessions.listStale.bind(h.sessions);
    h.sessions.listStale = async (...args) => {
      const candidates = await list(...args);
      // A complete claims the upload between the sweep's read and its drop.
      await h.sessions.claimComplete(7, o.uploadId, claimStaleBefore(NOW), NOW);
      return candidates;
    };
    expect(await sweepStaleUploads(h.deps, 7)).toBe(0);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    expect(h.multipart.aborted).toEqual([]);
  });

  it('regression: an unclaimed stale candidate is claimed, then dropped, and counted', async () => {
    const h = chunkedHarness(NOW);
    h.sessions.createdAt = new Date(NOW.getTime() - STALE_UPLOAD_MS - 60_000);
    const o = await opened(h, false);
    expect(await sweepStaleUploads(h.deps, 7)).toBe(1);
    expect(h.sessions.claims.map((c) => c.id)).toEqual([o.uploadId]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(false);
  });
});

describe('a part lands only while no claim holds the upload', () => {
  it('regression: a duplicate writer is rejected before R2 and a replacement hides the prior part', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const send = () => uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
    const upload = h.multipart.uploadPart.bind(h.multipart);
    let calls = 0;
    h.multipart.uploadPart = async (...args) => {
      calls++;
      if (calls === 1) {
        expect(await h.sessions.listParts(o.uploadId)).toEqual([]);
        expect(await send()).toMatchObject({ ok: false, code: 'upload_completing' });
      }
      return upload(...args);
    };
    expect(await send()).toMatchObject({ ok: true });
    expect(calls).toBe(1);
  });

  it('regression: a claim taken while the part streamed refuses it (upload_completing) and records no part', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h, false);
    const upload = h.multipart.uploadPart.bind(h.multipart);
    h.multipart.uploadPart = async (...args) => {
      const stored = await upload(...args);
      await h.sessions.claimComplete(7, o.uploadId, claimStaleBefore(NOW), NOW);
      return stored;
    };
    const sent = await uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
    expect(sent).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.sessions.parts.size).toBe(0);
    expect(h.spans.spans.at(-1)!.span).toMatchObject({ error: expect.stringMatching(/^upload_completing: /), attributes: { operation: 'uploadPart' } });
  });
});

describe('the claim is released only while it is still this claim', () => {
  it('regression: releasing a claim another caller has since retaken leaves the new claim in place', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    const first = await h.sessions.claimComplete(7, o.uploadId, claimStaleBefore(NOW), NOW);
    // The first claim went stale; a later caller retakes the upload.
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    const second = await h.sessions.claimComplete(7, o.uploadId, claimStaleBefore(later), later);
    expect(second).toEqual(later);
    await h.sessions.releaseClaim(o.uploadId, first!);
    expect(h.sessions.rows.get(o.uploadId)!.completingAt).toEqual(later);
  });
});

describe('complete stamps the claim with the injected clock', () => {
  it('regression: the claim is the deps.now instant, not the store\'s clock', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.sessions.now = new Date('2030-01-01T00:00:00Z');
    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: true });
    expect(h.sessions.claims).toEqual([{ id: o.uploadId, at: NOW }]);
  });
});

describe('R2 InvalidPart at complete is retryable', () => {
  it('regression: InvalidPart aborts nothing, keeps the session, releases the claim, and a retry completes', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.multipart.failComplete = invalidPart();
    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: false, code: 'incomplete_upload', path: 'model.gguf' });
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    expect(h.sessions.isClaimed(o.uploadId)).toBe(false);

    h.multipart.failComplete = null;
    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: true });
  });

  it('regression: any other complete failure is still terminal (aborted, session dropped)', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.multipart.failComplete = new Error('r2 down');
    expect(await completeUpload(h.deps, { ...USER, uploadId: o.uploadId })).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(h.multipart.aborted).toHaveLength(1);
    expect(h.sessions.rows.has(o.uploadId)).toBe(false);
  });

  it('isInvalidPartError matches R2\'s InvalidPart by code or message, and nothing else', () => {
    expect(isInvalidPartError(invalidPart())).toBe(true);
    expect(isInvalidPartError(new Error('InvalidPart: etag mismatch'))).toBe(true);
    expect(isInvalidPartError(Object.assign(new Error('x'), { code: 'InvalidPart' }))).toBe(true);
    expect(isInvalidPartError(Object.assign(new Error('x'), { code: 10025 }))).toBe(true);
    expect(isInvalidPartError(new Error('no such multipart upload'))).toBe(false);
    expect(isInvalidPartError(new Error('InvalidPartNumber'))).toBe(false);
    expect(isInvalidPartError(null)).toBe(false);
  });
});
