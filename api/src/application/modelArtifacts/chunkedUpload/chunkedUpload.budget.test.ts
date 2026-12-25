/**
 * Deterministic round-trip budgets of the chunked upload (counts and calls in flight, never wall
 * time). Before these, a 64-file bundle paid 64 R2 round trips one after another at init, complete
 * and abort, and opening an upload waited for the sweep of every abandoned one (663 round trips).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARTIFACT_HEADER_BYTES } from '@builderforce/model-artifact';
import { runInRequestScope } from '../../shared/requestScope';
import { FILE_FAN_OUT } from '../fileFanOut';
import { jsonBytes, safetensorsBytes } from '../modelArtifactFakes.testUtil';
import { abortUpload, sweepStaleUploads } from './abortUpload';
import { HEADERS_HELD, headerReadAhead } from './headerReadAhead';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { CHUNKED_PART_BYTES, STALE_SWEEP_BUDGET_MS, STALE_SWEEP_LIMIT } from './chunkedUploadPolicy';
import { assembleParts, completeUpload } from './completeUpload';
import { initUpload } from './initUpload';
import { uploadPart } from './uploadPart';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../observability/caughtErrorReporter')>()),
  reportCaughtError: (_err: unknown, details: { operation?: unknown }) => void reported.push(details.operation),
}));
afterEach(() => void reported.splice(0));

const CALLER = { tenantId: 7, jobId: null };
const FILES = ['config.json', 'tokenizer.json', ...Array.from({ length: 62 }, (_, i) => `model-${i}.safetensors`)]
  .map((path) => ({ path, data: path.endsWith('.json') ? jsonBytes({}) : safetensorsBytes() }));

type Method = 'create' | 'complete' | 'abort';

/** Hold each R2 call for a turn and record how many there were, and the most ever in flight. */
function meter(h: ReturnType<typeof chunkedHarness>, method: Method) {
  const seen = { calls: 0, peak: 0 };
  let inFlight = 0;
  const original = h.multipart[method].bind(h.multipart) as (...args: unknown[]) => Promise<unknown>;
  vi.spyOn(h.multipart, method as 'abort').mockImplementation((async (...args: unknown[]) => {
    seen.calls += 1;
    seen.peak = Math.max(seen.peak, ++inFlight);
    await new Promise<void>((resolve) => setImmediate(resolve));
    try {
      return await original(...args);
    } finally {
      inFlight -= 1;
    }
  }) as never);
  return seen;
}

async function open(h: ReturnType<typeof chunkedHarness>) {
  const r = await initUpload(h.deps, { ...CALLER, createdBy: null, format: 'hf-bundle', files: FILES.map((f) => ({ path: f.path, bytes: f.data.byteLength })) });
  if (!r.ok) throw new Error(r.reason);
  return r;
}
async function fill(h: ReturnType<typeof chunkedHarness>, uploadId: string) {
  for (const f of FILES) {
    const r = await uploadPart(h.deps, { ...CALLER, uploadId, path: f.path, partNumber: 1, ...partBody(f.data) });
    if (!r.ok) throw new Error(r.reason);
  }
}

describe('chunked upload round-trip budget', () => {
  it('regression: init opens 64 files FILE_FAN_OUT at a time, answered in the declared order', async () => {
    const h = chunkedHarness();
    const creates = meter(h, 'create');
    const r = await open(h);
    expect(creates).toEqual({ calls: 64, peak: FILE_FAN_OUT });
    expect(r.files.map((f) => f.path)).toEqual(FILES.map((f) => f.path));
    expect([...h.sessions.rows.values()][0]!.files.map((f) => f.path)).toEqual(FILES.map((f) => f.path));
  });

  it('regression: complete finishes 64 files FILE_FAN_OUT at a time, the manifest in the declared order', async () => {
    const h = chunkedHarness();
    const { uploadId } = await open(h);
    await fill(h, uploadId);
    const completes = meter(h, 'complete');
    const r = await completeUpload(h.deps, { ...CALLER, uploadId });
    if (!r.ok) throw new Error(r.reason);
    expect(completes).toEqual({ calls: 64, peak: FILE_FAN_OUT });
    expect(r.artifact.manifest.files.map((f) => f.path)).toEqual(FILES.map((f) => f.path));
  });

  it('regression: complete reads each header once, HEADERS_HELD at a time, within its memory budget', async () => {
    const h = chunkedHarness();
    const { uploadId } = await open(h);
    await fill(h, uploadId);
    let held = 0;
    let peak = 0;
    const readHeader = h.sessions.readHeader.bind(h.sessions);
    vi.spyOn(h.sessions, 'readHeader').mockImplementation(async (id, path) => {
      peak = Math.max(peak, ++held);
      await new Promise<void>((resolve) => setImmediate(resolve));
      held -= 1;
      return readHeader(id, path);
    });
    expect((await completeUpload(h.deps, { ...CALLER, uploadId })).ok).toBe(true);
    expect(h.sessions.headerReads).toEqual(FILES.map((f) => f.path));
    expect(peak).toBe(HEADERS_HELD);
    // The raw bytes held; the read's transient heap is ~4.7x that (headerReadAhead.ts).
    expect(HEADERS_HELD * ARTIFACT_HEADER_BYTES).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it('headers read ahead but not yet asked for count against the budget, and a failed read reaches its asker', async () => {
    const files = Array.from({ length: 10 }, (_, i) => ({ path: String(i) }));
    const started: number[] = [];
    const readFile = headerReadAhead(files, async (file) => {
      const i = Number(file.path);
      started.push(i);
      if (i === 6) throw new Error('db');
      return new Uint8Array([i]);
    });
    // Asked with a copy, as the validator asks (it normalises each file's path).
    const read = (i: number) => readFile({ path: String(i) });
    // Out of order, as a LoRA bundle's config is: 5 is taken, 6 to 8 stay held, so 0 may start alone.
    expect(await read(5)).toEqual(new Uint8Array([5]));
    expect(await read(0)).toEqual(new Uint8Array([0]));
    expect(started).toEqual([5, 6, 7, 8, 0]);
    await expect(read(6)).rejects.toThrow('db');
  });

  it('regression: a primary asked for first, wherever it is listed, is not read again ahead of its sidecars', async () => {
    const files = ['a.json', 'b.json', 'm.gguf', 'c.json', 'd.json'].map((path) => ({ path }));
    const started: string[] = [];
    const read = headerReadAhead(files, async (file) => { started.push(file.path); return new Uint8Array(1); });
    // The single-file rule's order: the primary, then every sidecar in the listed order.
    for (const path of ['m.gguf', 'a.json', 'b.json', 'c.json', 'd.json']) await read({ path });
    expect([...started].sort()).toEqual(files.map((f) => f.path).sort());
  });

  it('regression: a file refused at init aborts every multipart upload opened beside it', async () => {
    const h = chunkedHarness();
    const create = h.multipart.create.bind(h.multipart);
    vi.spyOn(h.multipart, 'create').mockImplementation(async (key, type) => {
      if (key.endsWith('model-3.safetensors')) throw new Error('r2 refused');
      await new Promise<void>((resolve) => setImmediate(resolve));
      return create(key, type);
    });
    await expect(open(h)).rejects.toThrow('the upload could not be opened');
    expect(h.multipart.aborted.length).toBeGreaterThan(0);
    expect(h.multipart.open.size).toBe(0);
    expect(h.sessions.rows.size).toBe(0);
  });

  it('regression: a file failing mid-complete leaves nothing: every file completed beside it is removed', async () => {
    const h = chunkedHarness();
    const { uploadId } = await open(h);
    await fill(h, uploadId);
    const complete = h.multipart.complete.bind(h.multipart);
    vi.spyOn(h.multipart, 'complete').mockImplementation(async (key, id, parts) => {
      if (key.endsWith('model-3.safetensors')) throw new Error('r2 refused');
      await new Promise<void>((resolve) => setImmediate(resolve));
      await complete(key, id, parts);
    });
    expect(await completeUpload(h.deps, { ...CALLER, uploadId })).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(h.blobs.objects.size).toBe(0);
    expect(h.multipart.open.size).toBe(0);
  });

  it('regression: abort releases 64 files FILE_FAN_OUT at a time', async () => {
    const h = chunkedHarness();
    const { uploadId } = await open(h);
    const aborts = meter(h, 'abort');
    expect(await abortUpload(h.deps, { ...CALLER, uploadId })).toEqual({ ok: true });
    expect(aborts).toEqual({ calls: 64, peak: FILE_FAN_OUT });
  });

  it('regression: opening an upload does not wait for the stale sweep', async () => {
    const h = chunkedHarness();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(h.sessions, 'listStale').mockImplementation(async () => { await held; return []; });
    const deferred: Promise<unknown>[] = [];
    // Would never resolve if the sweep were awaited: nothing releases it until afterwards.
    await runInRequestScope({ env: {}, waitUntil: (task) => void deferred.push(task) }, () => open(h));
    release();
    await Promise.all(deferred);
    expect(h.sessions.listStale).toHaveBeenCalledTimes(1);
  });

  it('regression: one request sweeps at most STALE_SWEEP_LIMIT uploads, never its own', async () => {
    const h = chunkedHarness();
    for (let i = 0; i < STALE_SWEEP_LIMIT + 3; i++) await open(h);
    for (const row of h.sessions.rows.values()) h.sessions.lastPartAt.set(row.id, new Date(0));
    const mine = await open(h);
    expect(h.multipart.aborted).toHaveLength(STALE_SWEEP_LIMIT * FILES.length);
    // The three past the limit wait for the next upload; the new one is untouched.
    expect(h.sessions.rows.size).toBe(3 + 1);
    expect(h.sessions.rows.has(mine.uploadId)).toBe(true);
  });

  it('regression: a sweep past its time budget starts on no more uploads, and the next one finds them unclaimed', async () => {
    const h = chunkedHarness();
    for (let i = 0; i < 3; i++) await open(h);
    for (const row of h.sessions.rows.values()) h.sessions.lastPartAt.set(row.id, new Date(0));
    const start = h.sessions.now.getTime();
    let elapsed = 0;
    const deps = { ...h.deps, now: () => new Date(start + elapsed) };
    // The first upload's drop uses up the budget.
    const drop = h.sessions.delete.bind(h.sessions);
    vi.spyOn(h.sessions, 'delete').mockImplementation(async (id, at) => { elapsed += STALE_SWEEP_BUDGET_MS; return drop(id, at); });
    expect(await sweepStaleUploads(deps, 7)).toBe(1);
    expect(h.sessions.rows.size).toBe(2);
    expect([...h.sessions.rows.keys()].some((id) => h.sessions.isClaimed(id))).toBe(false);
    expect(h.multipart.aborted).toHaveLength(FILES.length);
    // A later sweep, with its own budget, takes up where this one stopped.
    expect(await sweepStaleUploads(deps, 7)).toBe(1);
    expect(h.sessions.rows.size).toBe(1);
  });

  it('regression: a failed sweep is reported and does not change the answer', async () => {
    const h = chunkedHarness();
    vi.spyOn(h.sessions, 'listStale').mockRejectedValue(new Error('db'));
    const deferred: Promise<unknown>[] = [];
    const r = await runInRequestScope({ env: {}, waitUntil: (task) => void deferred.push(task) }, () => open(h));
    await expect(Promise.all(deferred)).resolves.toBeDefined();
    expect(r.ok).toBe(true);
    expect(reported).toEqual(['sweepStale']);
  });

  it('regression: assembling the largest file (8 192 parts) reads each part a constant number of times', () => {
    const count = 8192;
    let reads = 0;
    const parts = Array.from({ length: count }, (_, i) => ({
      uploadId: 'u', path: 'm.gguf', etag: 'e', sha256: 'a'.repeat(64), bytes: CHUNKED_PART_BYTES,
      get partNumber() { reads += 1; return i + 1; },
    }));
    const session = { files: [{ path: 'm.gguf', bytes: count * CHUNKED_PART_BYTES }] } as unknown as Parameters<typeof assembleParts>[0];
    expect(assembleParts(session, parts).ok).toBe(true);
    expect(reads).toBeLessThanOrEqual(5 * count);
  });
});
