/**
 * How the cost of storing an artifact grows with its files, at 1, 8 and 64 (the most one holds):
 * database queries (counted on the real repositories, PGlite), R2 calls and the bytes in flight.
 * Counts only, never wall time. R2 has no bulk call for a multipart create, complete or abort, so
 * those are one per file; everything else that can be constant is.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { FILE_FAN_OUT } from '../../application/modelArtifacts/fileFanOut';
import { FakeBlobStore, ggufBytes, jsonBytes, safetensorsBytes } from '../../application/modelArtifacts/modelArtifactFakes.testUtil';
import { storeArtifact } from '../../application/modelArtifacts/storeArtifact';
import { ARTIFACT_MAX_FILES } from '../../application/modelArtifacts/validateArtifactFiles';
import { abortUpload } from '../../application/modelArtifacts/chunkedUpload/abortUpload';
import { chunkedHarness } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadFakes.testUtil';
import { CHUNKED_MAX_PARTS, CHUNKED_FILE_MAX_BYTES, CHUNKED_MAX_UPLOAD_PARTS } from '../../application/modelArtifacts/chunkedUpload/chunkedUploadPolicy';
import { completeUpload } from '../../application/modelArtifacts/chunkedUpload/completeUpload';
import { HEADERS_HELD } from '../../application/modelArtifacts/chunkedUpload/headerReadAhead';
import { initUpload } from '../../application/modelArtifacts/chunkedUpload/initUpload';
import { ArtifactDbRepository } from './artifactDbRepository';
import { ownModelDatabase, uploadedOver, type RecordedQuery } from './ownModelDatabase.testUtil';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const NOW = new Date();
const SIZES = [1, 8, 64] as const;

let pg: PGlite;
let db: Db;
let queries: RecordedQuery[];
beforeAll(async () => { ({ pg, db, queries } = await ownModelDatabase()); });
afterAll(() => pg.close());
beforeEach(() => pg.exec('DELETE FROM model_artifact_uploads; DELETE FROM model_artifacts;'));

/** `n` files of a valid artifact: a GGUF alone, or a bundle. */
function filesOf(n: number): { format: 'gguf' | 'hf-bundle'; files: Array<{ path: string; data: Uint8Array }> } {
  if (n === 1) return { format: 'gguf', files: [{ path: 'model.gguf', data: ggufBytes('qwen3') }] };
  const weights = Array.from({ length: n - 2 }, (_, i) => ({ path: `model-${i}.safetensors`, data: safetensorsBytes() }));
  return { format: 'hf-bundle', files: [{ path: 'config.json', data: jsonBytes({}) }, { path: 'tokenizer.json', data: jsonBytes({}) }, ...weights] };
}

/** What `run` costs: its queries. */
async function queriesOf(run: () => Promise<unknown>): Promise<number> {
  const before = queries.length;
  await run();
  return queries.length - before;
}

/** The most bytes `method`'s calls hold at once, each held for a turn, and how many calls there were. */
function inFlight<T extends object>(target: T, method: keyof T & string, bytesOf: (args: unknown[], answer: unknown) => number) {
  const seen = { calls: 0, peakCalls: 0, largest: 0 };
  let open = 0;
  const original = (target[method] as (...args: unknown[]) => Promise<unknown>).bind(target);
  Object.assign(target, {
    [method]: async (...args: unknown[]) => {
      seen.calls += 1;
      seen.peakCalls = Math.max(seen.peakCalls, ++open);
      await new Promise<void>((resolve) => setImmediate(resolve));
      try {
        const answer = await original(...args);
        seen.largest = Math.max(seen.largest, bytesOf(args, answer));
        return answer;
      } finally {
        open -= 1;
      }
    },
  });
  return seen;
}

it('init, complete and abort: a constant number of queries but one header read per file; one R2 call per file', async () => {
  const seen: Array<Record<string, number>> = [];
  // Each harness mints the same ids, so the rows go between two of them.
  const fresh = async (n: number) => {
    await pg.exec('DELETE FROM model_artifact_uploads; DELETE FROM model_artifacts;');
    const { format, files } = filesOf(n);
    return { format, files, ...(await uploadedOver(db, NOW, format, files)) };
  };
  for (const n of SIZES) {
    const u = await fresh(n);
    const creates = vi.spyOn(u.multipart, 'create');
    const { format, files } = u;
    const init = await queriesOf(() => initUpload(u.deps, { tenantId: 7, jobId: null, createdBy: null, format, files: files.map((f) => ({ path: f.path, bytes: f.data.byteLength })) }));
    const created = creates.mock.calls.length;
    const headers = inFlight(u.sessions, 'readHeader', (_args, answer) => (answer as Uint8Array).byteLength);
    const completes = vi.spyOn(u.multipart, 'complete');
    const complete = await queriesOf(async () => expect(await completeUpload(u.deps, u.ask)).toMatchObject({ ok: true }));
    // The headers held at once never grow past the budget, whatever the number of files.
    expect(headers.calls).toBe(n);
    expect(headers.peakCalls).toBe(Math.min(n, HEADERS_HELD));

    const second = await fresh(n);
    const aborts = vi.spyOn(second.multipart, 'abort');
    const deletes = vi.spyOn(second.blobs, 'delete');
    const abort = await queriesOf(async () => expect(await abortUpload(second.deps, second.ask)).toEqual({ ok: true }));
    seen.push({ n, init, created, complete, completed: completes.mock.calls.length, abort, aborted: aborts.mock.calls.length, deletes: deletes.mock.calls.length });
  }
  expect(seen).toEqual(SIZES.map((n) => ({ n, init: 2, created: n, complete: 5 + n, completed: n, abort: 4, aborted: n, deletes: 1 })));
});

it('a small upload: one insert, one put per file, FILE_FAN_OUT at a time, and no second copy of the bytes', async () => {
  for (const n of SIZES) {
    const { format, files } = filesOf(n);
    const blobs = new FakeBlobStore();
    const puts = inFlight(blobs, 'put', (args) => (args[1] as Uint8Array).byteLength);
    const count = await queriesOf(async () => {
      const stored = await storeArtifact({ repo: new ArtifactDbRepository(db), blobs }, { tenantId: 7, format, files: files.map((f) => ({ path: f.path, bytes: f.data })) });
      expect(stored.ok).toBe(true);
    });
    expect([count, puts.calls, puts.peakCalls]).toEqual([1, n, Math.min(n, FILE_FAN_OUT)]);
    // What is stored IS the request's own buffer.
    const sent = new Set(files.map((f) => f.data));
    for (const object of blobs.objects.values()) expect(sent.has(object.bytes)).toBe(true);
  }
});

it('regression: 64 files is the cap of BOTH doors; a 65th is refused before a query or an R2 call', async () => {
  expect(ARTIFACT_MAX_FILES).toBe(64);
  const { format, files } = filesOf(65);
  const h = chunkedHarness(NOW);
  const refusal = { ok: false, code: 'invalid_files', reason: 'an artifact holds at most 64 files' };
  expect(await initUpload(h.deps, { tenantId: 7, jobId: null, createdBy: null, format, files: files.map((f) => ({ path: f.path, bytes: f.data.byteLength })) })).toMatchObject(refusal);
  const store = { repo: new ArtifactDbRepository(db), blobs: h.blobs };
  const count = await queriesOf(async () => expect(await storeArtifact(store, { tenantId: 7, format, files: files.map((f) => ({ path: f.path, bytes: f.data })) })).toMatchObject(refusal));
  expect([count, h.multipart.open.size, h.blobs.objects.size]).toEqual([0, 0, 0]);
});

it('regression: an upload of more parts than a complete can read is refused when it opens', async () => {
  const h = chunkedHarness(NOW);
  const whole = CHUNKED_MAX_UPLOAD_PARTS / CHUNKED_MAX_PARTS;
  const open = (extra: Array<{ path: string; bytes: number }>) => initUpload(h.deps, {
    tenantId: 7, jobId: null, createdBy: null, format: 'hf-bundle',
    files: [...Array.from({ length: whole }, (_, i) => ({ path: `model-${i}.safetensors`, bytes: CHUNKED_FILE_MAX_BYTES })), ...extra],
  });
  expect(await open([])).toMatchObject({ ok: true });
  expect(await open([{ path: 'config.json', bytes: 1 }])).toMatchObject({ ok: false, code: 'invalid_files', reason: 'an upload holds at most 32768 parts of 33554432 bytes' });
});
