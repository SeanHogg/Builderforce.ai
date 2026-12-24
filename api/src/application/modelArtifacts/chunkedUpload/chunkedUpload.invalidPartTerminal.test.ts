/**
 * R2's `InvalidPart` on the SECOND file of a multi-file upload is terminal (completeUpload.ts,
 * `RetryablePart`): the first file's multipart upload is already completed and spent, so nothing
 * can be retried. The intake removes the completed file, reports the error and records the span;
 * the remaining multipart upload is aborted and the session — with its claim — is dropped.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evermindBytes, jsonBytes } from '../modelArtifactFakes.testUtil';
import { initUpload } from './initUpload';
import { uploadPart } from './uploadPart';
import { completeUpload } from './completeUpload';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';

const reported = vi.hoisted(() => ({ calls: [] as Array<{ err: unknown; operation: unknown }> }));
vi.mock('../../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../observability/caughtErrorReporter')>()),
  reportCaughtError: (err: unknown, details: { operation?: unknown }) => {
    reported.calls.push({ err, operation: details?.operation });
  },
}));

const USER = { tenantId: 7, jobId: null } as const;
const NOW = new Date('2026-12-24T01:00:00Z');
const MODEL = evermindBytes();
const TOKENIZER = jsonBytes({ vocab: {}, merges: [] });

/** The error R2's binding throws when a listed part is not the stored one. */
const invalidPart = () => new Error('completeMultipartUpload: One or more of the specified parts could not be found. (10025)');

beforeEach(() => {
  reported.calls.length = 0;
});

describe('InvalidPart on the second file of a multi-file upload', () => {
  it('regression: is terminal — the completed file is removed, the rest aborted, the session and its claim dropped, the error reported', async () => {
    const h = chunkedHarness(NOW);
    const opened = await initUpload(h.deps, {
      ...USER,
      createdBy: 'user-1',
      format: 'evermind',
      files: [{ path: 'model.evermind', bytes: MODEL.byteLength }, { path: 'tokenizer.json', bytes: TOKENIZER.byteLength }],
      traceId: 'c'.repeat(32),
    });
    if (!opened.ok) throw new Error(opened.reason);
    const [model, tokenizer] = opened.files;
    expect((await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.evermind', partNumber: 1, ...partBody(MODEL) })).ok).toBe(true);
    expect((await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'tokenizer.json', partNumber: 1, ...partBody(TOKENIZER) })).ok).toBe(true);

    // The first file completes; R2 refuses the second as InvalidPart.
    const complete = h.multipart.complete.bind(h.multipart);
    let calls = 0;
    h.multipart.complete = async (...args) => {
      if (++calls === 2) throw invalidPart();
      return complete(...args);
    };

    const result = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });

    expect(result).toMatchObject({ ok: false, code: 'storage_failed' });
    // The completed first file was removed by the intake's compensation.
    expect(h.multipart.completed).toEqual([model!.key]);
    expect(h.blobs.objects.has(model!.key)).toBe(false);
    // The second file's still-open multipart upload was aborted.
    expect(h.multipart.aborted).toEqual([tokenizer!.key]);
    // The session is dropped, so no claim holds anything and nothing is registered.
    expect(h.sessions.rows.has(opened.uploadId)).toBe(false);
    expect(h.sessions.isClaimed(opened.uploadId)).toBe(false);
    expect(h.repo.rows.size).toBe(0);
    // The error is reported, and the attempt's span records the failure.
    expect(reported.calls.some((c) => c.operation === 'store' && c.err instanceof Error && /10025/.test(c.err.message))).toBe(true);
    expect(h.spans.spans.at(-1)!.span).toMatchObject({ error: expect.stringMatching(/storage_failed/) });
  });
});
