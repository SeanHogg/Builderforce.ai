import { describe, expect, it } from 'vitest';
import { ARTIFACT_HEADER_BYTES, compositePartDigest } from '@builderforce/model-artifact';
import { sha256Bytes, sha256HexBytes } from '../../../domain/shared/hash';
import { ggufBytes, loraAdapterFiles, safetensorsBytes } from '../modelArtifactFakes.testUtil';
import { JOB_TRACE } from '../../training/trainingFakes.testUtil';
import { CHUNKED_PART_BYTES, STALE_UPLOAD_MS, expectedPartBytes, partCount } from './chunkedUploadPolicy';
import { initUpload, type InitUploadInput } from './initUpload';
import { uploadPart } from './uploadPart';
import { completeUpload } from './completeUpload';
import { abortUpload } from './abortUpload';
import { storeArtifact } from '../storeArtifact';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';

/** A GGUF of `size` bytes: a real header, then filler. */
function bigGguf(size: number, arch: string | null = 'qwen3'): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set(ggufBytes(arch));
  for (let i = 4096; i < size; i += 4096) bytes[i] = i % 251;
  return bytes;
}

const TWO_PARTS = CHUNKED_PART_BYTES + 1024;
const USER = { tenantId: 7, jobId: null } as const;

function initInput(files: InitUploadInput['files'], over: Partial<InitUploadInput> = {}): InitUploadInput {
  return { ...USER, createdBy: 'user-1', format: 'gguf', files, ...over };
}

/** Send every part of `bytes` as `path`, in the order given (default 1..k). */
async function sendParts(h: ReturnType<typeof chunkedHarness>, uploadId: string, path: string, bytes: Uint8Array, order?: number[], caller = USER as { tenantId: number; jobId: string | null }) {
  const k = partCount(bytes.byteLength);
  for (const n of order ?? Array.from({ length: k }, (_, i) => i + 1)) {
    const start = (n - 1) * CHUNKED_PART_BYTES;
    const result = await uploadPart(h.deps, { ...caller, uploadId, path, partNumber: n, ...partBody(bytes.subarray(start, start + expectedPartBytes(bytes.byteLength, n)!)) });
    expect(result.ok).toBe(true);
  }
}

describe('chunked upload — part arithmetic', () => {
  it('splits a file into equal parts and a remainder', () => {
    expect(partCount(TWO_PARTS)).toBe(2);
    expect(expectedPartBytes(TWO_PARTS, 1)).toBe(CHUNKED_PART_BYTES);
    expect(expectedPartBytes(TWO_PARTS, 2)).toBe(1024);
    expect(expectedPartBytes(TWO_PARTS, 3)).toBeNull();
    expect(expectedPartBytes(TWO_PARTS, 0)).toBeNull();
    expect(expectedPartBytes(100, 1)).toBe(100);
  });
});

describe('chunked upload — init → parts → complete', () => {
  it('regression: registers a two-part GGUF with the sha256-parts-32MiB digest of its parts, through the one registration path', async () => {
    const h = chunkedHarness();
    const bytes = bigGguf(TWO_PARTS);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }]));
    if (!opened.ok) throw new Error(opened.reason);
    expect(opened).toMatchObject({ partSize: CHUNKED_PART_BYTES, files: [{ path: 'model.gguf', parts: 2 }] });
    expect(opened.files[0]!.key).toBe(`models/7/${opened.artifactId}/model.gguf`);

    // Out of order is fine: parts are independent until complete.
    await sendParts(h, opened.uploadId, 'model.gguf', bytes, [2, 1]);
    const done = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    if (!done.ok) throw new Error(done.reason);

    expect(done.artifact.id).toBe(opened.artifactId);
    expect(done.artifact.architecture).toBe('qwen3');
    const composite = await compositePartDigest(
      [await sha256HexBytes(bytes.subarray(0, CHUNKED_PART_BYTES)), await sha256HexBytes(bytes.subarray(CHUNKED_PART_BYTES))],
      sha256Bytes,
    );
    expect(done.artifact.manifest.files).toEqual([{ path: 'model.gguf', sha256: composite, bytes: bytes.byteLength, digestAlg: 'sha256-parts-32MiB' }]);
    expect(h.blobs.objects.get(opened.files[0]!.key)?.bytes.byteLength).toBe(bytes.byteLength);
    expect(h.sessions.rows.size).toBe(0);
    expect(h.sessions.parts.size).toBe(0);
    expect(h.spans.spans.map((s) => s.span.kind)).toEqual(['own_model.artifact']);
    expect(h.spans.spans[0]!.span.attributes).toMatchObject({ format: 'gguf', files: 1, bytes: bytes.byteLength });
  });

  it('regression: records each part digest and etag, keeps only part 1 header bytes, and listParts carries no header', async () => {
    const h = chunkedHarness();
    const bytes = bigGguf(TWO_PARTS);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }]));
    if (!opened.ok) throw new Error(opened.reason);
    const part2 = bytes.subarray(CHUNKED_PART_BYTES);
    const sent = await uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path: 'model.gguf', partNumber: 2, ...partBody(part2) });
    expect(sent).toMatchObject({ ok: true, partNumber: 2, sha256: await sha256HexBytes(part2) });
    await sendParts(h, opened.uploadId, 'model.gguf', bytes, [1]);
    const parts = await h.sessions.listParts(opened.uploadId);
    expect(parts).toHaveLength(2);
    for (const p of parts) expect(p).not.toHaveProperty('header');
    expect((await h.sessions.readHeader(opened.uploadId, 'model.gguf'))!.byteLength).toBe(ARTIFACT_HEADER_BYTES);
    expect(h.sessions.parts.get(`${opened.uploadId}|model.gguf|2`)!.header).toBeNull();
  });

  it('refuses a part of the wrong size, a part the file does not have, and a path it did not declare', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: TWO_PARTS }]));
    if (!opened.ok) throw new Error(opened.reason);
    const ask = (path: string, partNumber: number, size: number) => uploadPart(h.deps, { ...USER, uploadId: opened.uploadId, path, partNumber, ...partBody(new Uint8Array(size)) });
    expect(await ask('model.gguf', 1, 1024)).toMatchObject({ ok: false, code: 'invalid_part' });
    expect(await ask('model.gguf', 2, 1023)).toMatchObject({ ok: false, code: 'invalid_part' });
    expect(await ask('model.gguf', 3, 1024)).toMatchObject({ ok: false, code: 'invalid_part' });
    expect(await ask('other.gguf', 1, 1024)).toMatchObject({ ok: false, code: 'invalid_part' });
    expect(h.sessions.parts.size).toBe(0);
  });

  it('regression: complete is refused while a part is missing, and the upload stays open for it', async () => {
    const h = chunkedHarness();
    const bytes = bigGguf(TWO_PARTS);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }]));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'model.gguf', bytes, [2]);
    const early = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    expect(early).toMatchObject({ ok: false, code: 'incomplete_upload', path: 'model.gguf' });
    expect(h.repo.rows.size).toBe(0);
    expect(h.multipart.aborted).toEqual([]);
    expect(h.sessions.rows.size).toBe(1);

    await sendParts(h, opened.uploadId, 'model.gguf', bytes, [1]);
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: true });
  });

  it('regression: a bad magic in part 1 is refused at complete, every multipart upload is aborted and nothing is registered', async () => {
    const h = chunkedHarness();
    const bytes = bigGguf(TWO_PARTS);
    bytes.set([1, 2, 3, 4], 0);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }]));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'model.gguf', bytes);
    const result = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    expect(result).toMatchObject({ ok: false, code: 'invalid_files', path: 'model.gguf' });
    expect(h.multipart.aborted).toEqual([opened.files[0]!.key]);
    expect(h.multipart.completed).toEqual([]);
    expect(h.repo.rows.size).toBe(0);
    expect(h.blobs.objects.size).toBe(0);
    expect(h.sessions.rows.size).toBe(0);
    expect(h.spans.spans[0]!.span.error).toMatch(/^invalid_files/);
  });

  it('a multi-file bundle validates each member header (a LoRA adapter, one file per multipart upload)', async () => {
    const h = chunkedHarness();
    const { config, weights } = loraAdapterFiles();
    const opened = await initUpload(h.deps, initInput(
      [{ path: 'adapter_config.json', bytes: config.byteLength }, { path: 'adapter_model.safetensors', bytes: weights.byteLength }],
      { format: 'lora-adapter' },
    ));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'adapter_config.json', config);
    await sendParts(h, opened.uploadId, 'adapter_model.safetensors', weights);
    const done = await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId });
    expect(done.ok && done.artifact.manifest.files.map((f) => f.path).sort()).toEqual(['adapter_config.json', 'adapter_model.safetensors']);
  });

  it('a failed complete removes what was completed, aborts the rest and registers nothing', async () => {
    const h = chunkedHarness();
    const bytes = bigGguf(2048);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }]));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'model.gguf', bytes);
    h.multipart.failComplete = new Error('r2 down');
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(h.repo.rows.size).toBe(0);
    expect(h.multipart.aborted).toEqual([opened.files[0]!.key]);
    expect(h.sessions.rows.size).toBe(0);
  });

  it('init refuses an unsafe or duplicate path and an empty file before opening anything', async () => {
    const h = chunkedHarness();
    expect(await initUpload(h.deps, initInput([{ path: '../x.gguf', bytes: 10 }]))).toMatchObject({ ok: false, code: 'invalid_files' });
    expect(await initUpload(h.deps, initInput([{ path: 'a.gguf', bytes: 10 }, { path: 'a.gguf', bytes: 10 }]))).toMatchObject({ ok: false, code: 'invalid_files' });
    expect(await initUpload(h.deps, initInput([{ path: 'a.gguf', bytes: 0 }]))).toMatchObject({ ok: false, code: 'invalid_files' });
    expect(h.multipart.open.size).toBe(0);
    expect(h.sessions.rows.size).toBe(0);
  });
});

describe('regression: ONE registration path for small and chunked uploads', () => {
  it('the same bytes register the same row and span whichever door they come through; only the digest algorithm differs', async () => {
    const bytes = bigGguf(4096);
    const small = chunkedHarness();
    const stored = await storeArtifact({ ...small.deps.store, newId: () => 'same-id' }, { tenantId: 7, format: 'gguf', files: [{ path: 'model.gguf', bytes }], traceId: 'a'.repeat(32), license: 'apache-2.0' });
    if (!stored.ok) throw new Error(stored.reason);

    const big = chunkedHarness();
    big.deps.newId = (() => { const ids = ['same-id', 'upload-1']; return () => ids.shift()!; })();
    const opened = await initUpload(big.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }], { traceId: 'a'.repeat(32), license: 'apache-2.0' }));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(big, opened.uploadId, 'model.gguf', bytes);
    const done = await completeUpload(big.deps, { ...USER, uploadId: opened.uploadId });
    if (!done.ok) throw new Error(done.reason);

    const { createdBy: _a, manifest: smallManifest, ...smallRow } = stored.artifact;
    const { createdBy: _b, manifest: bigManifest, ...bigRow } = done.artifact;
    expect(bigRow).toEqual(smallRow);
    const { files: smallFiles, ...smallRest } = smallManifest;
    const { files: bigFiles, ...bigRest } = bigManifest;
    expect(bigRest).toEqual(smallRest);
    // A one-part file: the small door's plain sha256, the chunked door's composite of that one part.
    expect(smallFiles).toEqual([{ path: 'model.gguf', sha256: await sha256HexBytes(bytes), bytes: bytes.byteLength }]);
    expect(bigFiles).toEqual([{ path: 'model.gguf', sha256: await compositePartDigest([await sha256HexBytes(bytes)], sha256Bytes), bytes: bytes.byteLength, digestAlg: 'sha256-parts-32MiB' }]);
    expect(Object.keys(big.spans.spans[0]!.span.attributes).sort()).toEqual(Object.keys(small.spans.spans[0]!.span.attributes).sort());
  });
});

describe('chunked upload — scope', () => {
  it('another tenant upload id reads as not found on every step', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: 2048 }]));
    if (!opened.ok) throw new Error(opened.reason);
    const other = { tenantId: 8, jobId: null, uploadId: opened.uploadId };
    expect(await uploadPart(h.deps, { ...other, path: 'model.gguf', partNumber: 1, ...partBody(bigGguf(2048)) })).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(await completeUpload(h.deps, other)).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(await abortUpload(h.deps, other)).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(h.sessions.rows.size).toBe(1);
  });

  it('retains the comparison requirement fixed at init when an adapter upload completes', async () => {
    const h = chunkedHarness();
    h.jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B@rev1', status: 'running' });
    const job = { tenantId: 7, jobId: 'job-1' };
    const { config, weights } = loraAdapterFiles();
    const opened = await initUpload(h.deps, initInput([
      { path: 'adapter_config.json', bytes: config.byteLength },
      { path: 'adapter_model.safetensors', bytes: weights.byteLength },
    ], { ...job, format: 'lora-adapter', optimization: true }));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'adapter_config.json', config, undefined, job);
    await sendParts(h, opened.uploadId, 'adapter_model.safetensors', weights, undefined, job);
    const done = await completeUpload(h.deps, { ...job, uploadId: opened.uploadId });
    expect(done.ok && done.artifact.manifest.provenance).toMatchObject({ jobId: job.jobId, optimization: true });
  });

  it('a job token continues only an upload its own job opened; the job, not the body, decides base, provenance and trace', async () => {
    const h = chunkedHarness();
    h.jobs.seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B@rev1', status: 'running' });
    h.jobs.seed({ id: 'job-2', executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B', status: 'running' });
    const job = { tenantId: 7, jobId: 'job-1' };
    const bytes = bigGguf(2048);
    const opened = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: bytes.byteLength }], {
      ...job,
      traceId: 'f'.repeat(32),
      base: { hfRepo: 'evil/other', revision: 'x', fingerprint: '' },
    }));
    if (!opened.ok) throw new Error(opened.reason);

    // Another job's token, and a person's session, cannot touch it.
    expect(await uploadPart(h.deps, { tenantId: 7, jobId: 'job-2', uploadId: opened.uploadId, path: 'model.gguf', partNumber: 1, ...partBody(bytes) })).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(await completeUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_not_found' });
    expect(await completeUpload(h.deps, { tenantId: 7, jobId: 'job-2', uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_not_found' });

    await sendParts(h, opened.uploadId, 'model.gguf', bytes, undefined, job);
    const done = await completeUpload(h.deps, { ...job, uploadId: opened.uploadId });
    if (!done.ok) throw new Error(done.reason);
    expect(done.artifact).toMatchObject({ traceId: JOB_TRACE, sourceJobId: 'job-1', baseHfRepo: 'Qwen/Qwen3-0.6B', baseRevision: 'rev1' });
    // A GGUF is an export of a LoRA job, never its primary output.
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBeNull();
    expect(h.jobs.logs.at(-1)?.message).toMatch(/^Export artifact stored: gguf /);
  });

  it('a job token upload of the primary format points the job at the artifact', async () => {
    const h = chunkedHarness();
    h.jobs.seed({ executor: 'notebook', method: 'cpt', baseModel: 'Qwen/Qwen3-0.6B', outputFormat: 'safetensors', status: 'running' });
    const job = { tenantId: 7, jobId: 'job-1' };
    const weights = safetensorsBytes();
    const opened = await initUpload(h.deps, initInput([{ path: 'model.safetensors', bytes: weights.byteLength }], { ...job, format: 'safetensors' }));
    if (!opened.ok) throw new Error(opened.reason);
    await sendParts(h, opened.uploadId, 'model.safetensors', weights, undefined, job);
    const done = await completeUpload(h.deps, { ...job, uploadId: opened.uploadId });
    expect(done.ok).toBe(true);
    expect(h.jobs.rows.get('job-1')?.outputArtifactId).toBe(done.ok ? done.artifact.id : 'none');
  });

  it('a job token cannot open an upload of a format its job does not produce', async () => {
    const h = chunkedHarness();
    h.jobs.seed({ executor: 'notebook', method: 'rag-index', baseModel: 'Qwen/Qwen3-0.6B' });
    const result = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: 2048 }], { tenantId: 7, jobId: 'job-1' }));
    expect(result).toMatchObject({ ok: false, code: 'format_not_produced' });
    expect(h.multipart.open.size).toBe(0);
  });
});

describe('chunked upload — abort and stale sweep', () => {
  it('abort ends every multipart upload of the session and drops it', async () => {
    const h = chunkedHarness();
    const opened = await initUpload(h.deps, initInput([{ path: 'adapter_config.json', bytes: 10 }, { path: 'adapter_model.safetensors', bytes: 20 }], { format: 'lora-adapter' }));
    if (!opened.ok) throw new Error(opened.reason);
    expect(await abortUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toEqual({ ok: true });
    expect(h.multipart.aborted.sort()).toEqual(opened.files.map((f) => f.key).sort());
    expect(h.multipart.open.size).toBe(0);
    expect(h.sessions.rows.size).toBe(0);
    expect(await abortUpload(h.deps, { ...USER, uploadId: opened.uploadId })).toMatchObject({ ok: false, code: 'upload_not_found' });
  });

  it('opening an upload first aborts the tenant uploads older than a day', async () => {
    const h = chunkedHarness(new Date('2026-12-24T01:00:00Z'));
    h.sessions.createdAt = new Date(Date.parse('2026-12-24T01:00:00Z') - STALE_UPLOAD_MS - 1000);
    const stale = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: 2048 }]));
    if (!stale.ok) throw new Error(stale.reason);
    h.sessions.createdAt = new Date('2026-12-24T00:59:00Z');
    const fresh = await initUpload(h.deps, initInput([{ path: 'model.gguf', bytes: 2048 }]));
    if (!fresh.ok) throw new Error(fresh.reason);
    expect(h.sessions.rows.has(stale.uploadId)).toBe(false);
    expect(h.multipart.aborted).toEqual([stale.files[0]!.key]);
    expect(h.sessions.rows.has(fresh.uploadId)).toBe(true);
  });
});
