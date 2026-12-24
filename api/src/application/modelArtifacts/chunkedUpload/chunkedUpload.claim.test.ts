import { describe, expect, it } from 'vitest';
import { ggufBytes } from '../modelArtifactFakes.testUtil';
import { initUpload, type InitUploadInput } from './initUpload';
import { uploadPart } from './uploadPart';
import { completeUpload } from './completeUpload';
import { abortUpload } from './abortUpload';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { COMPLETE_CLAIM_STALE_MS, STALE_UPLOAD_MS, claimStaleBefore, completeClaimHeld } from './chunkedUploadPolicy';
import { sweepStaleUploads } from './abortUpload';

const USER = { tenantId: 7, jobId: null } as const;
const SIZE = 2048;

function gguf(): Uint8Array {
  const bytes = new Uint8Array(SIZE);
  bytes.set(ggufBytes('qwen3'));
  return bytes;
}

function initInput(over: Partial<InitUploadInput> = {}): InitUploadInput {
  return { ...USER, createdBy: 'user-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: SIZE }], traceId: 'c'.repeat(32), ...over };
}

async function openedWithPart(h: ReturnType<typeof chunkedHarness>, caller: { tenantId: number; jobId: string | null } = USER, over: Partial<InitUploadInput> = {}) {
  const opened = await initUpload(h.deps, initInput({ ...caller, ...over }));
  if (!opened.ok) throw new Error(opened.reason);
  const sent = await uploadPart(h.deps, { ...caller, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
  expect(sent.ok).toBe(true);
  return opened;
}

const errors = (h: ReturnType<typeof chunkedHarness>) => h.spans.spans.map((s) => s.span.error).filter(Boolean);

describe('completeUpload — the atomic claim', () => {
  it('regression: of two concurrent completes exactly one registers; the other is upload_completing and runs no compensation', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    const [a, b] = await Promise.all([
      completeUpload(h.deps, { ...USER, uploadId: opened.uploadId }),
      completeUpload(h.deps, { ...USER, uploadId: opened.uploadId }),
    ]);
    const results = [a, b];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.multipart.aborted).toEqual([]);
    expect(h.repo.rows.size).toBe(1);
    expect(h.blobs.objects.has(opened.files[0]!.key)).toBe(true);
  });

  it('regression: a complete while the claim is held touches nothing and leaves the upload open', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    await h.sessions.claimComplete(7, opened.uploadId, claimStaleBefore(h.sessions.now), h.sessions.now);
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.multipart.aborted).toEqual([]);
    expect(h.multipart.open.size).toBe(1);
    expect(h.sessions.rows.has(opened.uploadId)).toBe(true);
  });

  it('regression: an incomplete upload releases its claim, so the client can send the rest and complete', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput());
    if (!opened.ok) throw new Error(opened.reason);
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'incomplete_upload' });
    expect(h.sessions.isClaimed(opened.uploadId)).toBe(false);
    await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: true });
  });

  it('regression: a complete that THROWS (listParts) gives the claim back, so a retry can complete', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    h.sessions.failListParts = new Error('db down');
    await expect(completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).rejects.toThrow('db down');
    expect(h.sessions.isClaimed(opened.uploadId)).toBe(false);
    h.sessions.failListParts = null;
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: true });
  });

  it('regression: a STALE claim (a crashed complete) is reclaimable', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    h.sessions.rows.get(opened.uploadId)!.completingAt = new Date(h.sessions.now.getTime() - COMPLETE_CLAIM_STALE_MS - 1000);
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: true });
  });

  it('completeClaimHeld: only a live claim holds the upload', () => {
    const now = new Date('2026-12-24T01:00:00Z');
    expect(completeClaimHeld({ completingAt: null }, now)).toBe(false);
    expect(completeClaimHeld({ completingAt: now }, now)).toBe(true);
    expect(completeClaimHeld({ completingAt: new Date(now.getTime() - COMPLETE_CLAIM_STALE_MS - 1) }, now)).toBe(false);
  });

  it('headers are read one file at a time at complete', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    expect(h.sessions.headerReads).toEqual(['model.gguf']);
  });
});

describe('a held complete claim refuses parts and aborts; the sweep reads activity', () => {
  it('regression: a part while a complete holds the upload is upload_completing (409) and stores nothing', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    await h.sessions.claimComplete(7, opened.uploadId, claimStaleBefore(h.sessions.now), h.sessions.now);
    const partsBefore = h.sessions.parts.size;
    const sent = await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
    expect(sent).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.sessions.parts.size).toBe(partsBefore);
  });

  it('regression: an abort while a complete holds the upload is upload_completing and drops nothing', async () => {
    const h = chunkedHarness();
    const opened = await openedWithPart(h);
    await h.sessions.claimComplete(7, opened.uploadId, claimStaleBefore(h.sessions.now), h.sessions.now);
    expect(await abortUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(h.sessions.rows.has(opened.uploadId)).toBe(true);
    expect(h.multipart.aborted).toEqual([]);
  });

  it('regression: the stale sweep keeps an old session that received a part recently, and one a live complete holds', async () => {
    const h = chunkedHarness();
    h.sessions.createdAt = new Date(h.sessions.now.getTime() - STALE_UPLOAD_MS - 60_000);
    const active = await openedWithPart(h);
    const held = await initUpload(h.deps, initInput());
    if (!held.ok) throw new Error(held.reason);
    await h.sessions.claimComplete(7, held.uploadId, claimStaleBefore(h.sessions.now), h.sessions.now);
    const idle = await initUpload(h.deps, initInput());
    if (!idle.ok) throw new Error(idle.reason);
    expect(await sweepStaleUploads(h.deps, 7)).toBe(1);
    expect(h.sessions.rows.has(active.uploadId)).toBe(true);
    expect(h.sessions.rows.has(held.uploadId)).toBe(true);
    expect(h.sessions.rows.has(idle.uploadId)).toBe(false);
  });
});

describe('one journey, one trace', () => {
  it('regression: with no traceId sent, init mints ONE and every later span of the upload reuses it', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput({ traceId: undefined }));
    if (!opened.ok) throw new Error(opened.reason);
    expect(opened.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(h.sessions.rows.get(opened.uploadId)!.traceId).toBe(opened.traceId);
    await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 9, ...partBody(gguf()) });
    await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf()) });
    const done = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    if (!done.ok) throw new Error(done.reason);
    expect(done.artifact.traceId).toBe(opened.traceId);
    expect(h.spans.spans.length).toBeGreaterThanOrEqual(3);
    expect(new Set(h.spans.spans.map((s) => s.span.traceId))).toEqual(new Set([opened.traceId]));
  });
});

describe('chunked upload — a span on every failure path', () => {
  it('regression: init refusals (invalid files, a job that produces no such format) record an init span on the trace', async () => {
    const h = chunkedHarness();
    await initUpload(h.deps, initInput({ files: [{ path: '../x.gguf', bytes: 10 }] }));
    h.jobs.seed({ executor: 'notebook', method: 'rag-index', baseModel: 'Qwen/Qwen3-0.6B' });
    await initUpload(h.deps, initInput({ tenantId: 7, jobId: 'job-1' }));
    expect(h.spans.spans.map((s) => s.span.kind)).toEqual(['own_model.artifact', 'own_model.artifact']);
    expect(h.spans.spans[0]!.span).toMatchObject({ traceId: 'c'.repeat(32), attributes: { operation: 'init', format: 'gguf' } });
    expect(errors(h)).toEqual([expect.stringMatching(/^invalid_files: /), expect.stringMatching(/^format_not_produced: /)]);
  });

  it('regression: a refused part and a part whose body is not its declared length record uploadPart spans', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput());
    if (!opened.ok) throw new Error(opened.reason);
    await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 2, ...partBody(gguf()) });
    // The declared length is right, the body streams fewer bytes: the store fails the part.
    const short = await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(gguf().subarray(0, 100), SIZE) });
    expect(short).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(errors(h)).toEqual([expect.stringMatching(/^invalid_part: /), expect.stringMatching(/^storage_failed: /)]);
    expect(h.spans.spans.every((s) => s.span.attributes.operation === 'uploadPart' && s.span.traceId === 'c'.repeat(32))).toBe(true);
    expect(h.sessions.parts.size).toBe(0);
  });

  it('regression: complete refusals (unknown upload, incomplete, job gone) record complete spans', async () => {
    const h = chunkedHarness();
    await completeUpload(h.deps, { ...USER, uploadId: '00000000-0000-4000-8000-00000000ffff' });
    const opened = await initUpload(h.deps, initInput());
    if (!opened.ok) throw new Error(opened.reason);
    await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });

    h.jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B', status: 'running' });
    const job = { tenantId: 7, jobId: 'job-1' };
    const jobUpload = await openedWithPart(h, job);
    h.jobs.rows.delete('job-1');
    expect(await completeUpload(h.deps, { ...job, uploadId: jobUpload.uploadId })).toMatchObject({ ok: false, code: 'job_not_found' });

    expect(errors(h)).toEqual([
      expect.stringMatching(/^upload_not_found: /),
      expect.stringMatching(/^incomplete_upload: /),
      expect.stringMatching(/^job_not_found: /),
    ]);
    expect(h.spans.spans.every((s) => s.span.attributes.operation === 'complete')).toBe(true);
  });

  it('regression: a session that cannot be dropped records a dropSession span and fails visibly', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput());
    if (!opened.ok) throw new Error(opened.reason);
    h.sessions.failDelete = new Error('db down');
    await expect(abortUpload(h.deps, { ...USER, uploadId: opened.uploadId })).rejects.toThrow('db down');
    expect(h.spans.spans.at(-1)!.span).toMatchObject({ error: 'storage_failed: db down', attributes: { operation: 'dropSession' } });
  });
});
