/**
 * One answer to "is the upload held?": a crashed step's STALE claim blocks neither the up-front
 * check nor the part insert (`putPart` gets the same `claimStaleBefore` cutoff), and the stale
 * sweep's claim re-judges idleness in the same step (`claimStale`), so an upload revived by a part
 * after `listStale` named it is never dropped. The SQL is proven on PGlite
 * (`infrastructure/modelArtifacts/uploadSessionDbRepository.pglite.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { ggufBytes } from '../modelArtifactFakes.testUtil';
import { initUpload } from './initUpload';
import { uploadPart } from './uploadPart';
import { sweepStaleUploads } from './abortUpload';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { COMPLETE_CLAIM_STALE_MS, STALE_UPLOAD_MS } from './chunkedUploadPolicy';

const USER = { tenantId: 7, jobId: null } as const;
const SIZE = 2048;
const NOW = new Date('2026-12-24T01:00:00Z');

function gguf(): Uint8Array {
  const bytes = new Uint8Array(SIZE);
  bytes.set(ggufBytes('qwen3'));
  return bytes;
}

async function opened(h: ReturnType<typeof chunkedHarness>) {
  const o = await initUpload(h.deps, { ...USER, createdBy: 'user-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: SIZE }], traceId: 'c'.repeat(32) });
  if (!o.ok) throw new Error(o.reason);
  return o;
}

const sendPart = (h: ReturnType<typeof chunkedHarness>, uploadId: string) =>
  uploadPart(h.deps, { ...USER, uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });

describe('a stale claim has one answer', () => {
  it('regression: a part on an upload whose claim went stale (a crashed complete) is stored, not refused', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.sessions.rows.get(o.uploadId)!.completingAt = new Date(NOW.getTime() - COMPLETE_CLAIM_STALE_MS - 1000);
    expect(await sendPart(h, o.uploadId)).toMatchObject({ ok: true });
    expect(h.sessions.parts.size).toBe(1);
  });

  it('regression: a part while a LIVE claim holds the upload is still upload_completing', async () => {
    const h = chunkedHarness(NOW);
    const o = await opened(h);
    h.sessions.rows.get(o.uploadId)!.completingAt = new Date(NOW.getTime() - 60_000);
    expect(await sendPart(h, o.uploadId)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.sessions.parts.size).toBe(0);
  });
});

describe('the stale sweep re-judges idleness when it claims', () => {
  it('regression: a part committed after listStale named the session keeps it — the sweep aborts nothing', async () => {
    const h = chunkedHarness(NOW);
    h.sessions.createdAt = new Date(NOW.getTime() - STALE_UPLOAD_MS - 60_000);
    const o = await opened(h);
    const list = h.sessions.listStale.bind(h.sessions);
    h.sessions.listStale = async (...args) => {
      const candidates = await list(...args);
      // The client sends a part between the sweep's read and its claim.
      expect((await sendPart(h, o.uploadId)).ok).toBe(true);
      return candidates;
    };
    expect(await sweepStaleUploads(h.deps, 7)).toBe(0);
    expect(h.sessions.rows.has(o.uploadId)).toBe(true);
    expect(h.sessions.isClaimed(o.uploadId)).toBe(false);
    expect(h.multipart.aborted).toEqual([]);
  });
});
