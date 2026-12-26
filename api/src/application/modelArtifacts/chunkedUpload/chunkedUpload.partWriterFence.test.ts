/**
 * A part writer whose reservation went stale and was taken over (H4). R2 keeps the part stored LAST
 * under a number, so a superseded writer that still reached R2 would replace the bytes behind the etag
 * the database committed, and the complete would be refused (`InvalidPart`), never silently wrong:
 * every write has its own etag. The transfers here are driven by hand (deferred bytes, an injected
 * clock); the SQL is proven on PGlite (`uploadSessionPartWriter.pglite.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import { compositePartDigest } from '@builderforce/model-artifact';
import { sha256Bytes, sha256HexBytes } from '../../../domain/shared/hash';
import { evermindBytes, ggufBytes, jsonBytes } from '../modelArtifactFakes.testUtil';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { COMPLETE_CLAIM_STALE_MS } from './chunkedUploadPolicy';
import { completeUpload } from './completeUpload';
import { initUpload } from './initUpload';
import { uploadPart } from './uploadPart';

const USER = { tenantId: 7, jobId: null } as const;
const START = new Date('2026-12-24T01:00:00Z');
const SIZE = 2048;

/** A valid GGUF whose filler names the writer that sent it. */
function gguf(fill: number): Uint8Array {
  const bytes = new Uint8Array(SIZE).fill(fill);
  bytes.set(ggufBytes('qwen3'));
  return bytes;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => { resolve = r; });
  return { promise, resolve };
}

/** Let every pending stream and promise step run. */
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve)); };

/** A body the client has sent all but the last byte of, until `finish` (or `disconnect`). */
function slowBody(bytes: Uint8Array) {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start(c) { controller = c; c.enqueue(bytes.slice(0, -1)); } });
  return {
    body: { body, bytes: bytes.byteLength },
    /** The rest arrives; a body already given up on takes nothing. */
    finish() {
      try {
        controller.enqueue(bytes.slice(-1));
        controller.close();
      } catch (err) {
        if (!(err instanceof TypeError)) throw err;
      }
    },
    disconnect: () => controller.error(new Error('client went away')),
  };
}

async function open(files: Array<{ path: string; bytes: number }> = [{ path: 'model.gguf', bytes: SIZE }], format: 'gguf' | 'evermind' = 'gguf') {
  const h = chunkedHarness(START);
  let time = START;
  h.deps.now = () => time;
  const o = await initUpload(h.deps, { ...USER, createdBy: 'user-1', format, files, traceId: 'c'.repeat(32) });
  if (!o.ok) throw new Error(o.reason);
  return {
    h,
    keys: o.files.map((f) => f.key),
    /** Move the app's and the database's clock on. */
    advance(ms: number) { time = new Date(time.getTime() + ms); h.sessions.now = time; },
    send: (body: { body: ReadableStream<Uint8Array>; bytes: number }, path = files[0]!.path) => uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path, partNumber: 1, ...body }),
    complete: () => completeUpload(h.deps, { ...USER, uploadId: o.uploadId }),
  };
}

const STALE = COMPLETE_CLAIM_STALE_MS + 1000;

/** Send one part and return once R2 has its whole body but has not stored it; `commit` lets it. Later parts store at once. */
async function sendUncommitted(u: Awaited<ReturnType<typeof open>>, bytes: Uint8Array, path?: string) {
  const [arrived, commit] = [deferred(), deferred()];
  u.h.multipart.beforePartStored = () => { arrived.resolve(); return commit.promise; };
  const answer = u.send(partBody(bytes), path);
  // The store's own signal, not a number of ticks: hashing the body takes as long as it takes.
  await arrived.promise;
  u.h.multipart.beforePartStored = null;
  return { answer, commit: commit.resolve };
}

describe('a superseded part writer cannot replace the committed part', () => {
  it('regression: late success — A finishes after B took the stale slot and committed; B\'s bytes complete under B\'s digest', async () => {
    const u = await open();
    const slow = slowBody(gguf(0xaa));
    const a = u.send(slow.body);
    await settle();
    u.advance(STALE);
    const b = await u.send(partBody(gguf(0xbb)));
    expect(b).toMatchObject({ ok: true });

    slow.finish();
    expect(await a).toMatchObject({ ok: false, code: 'upload_completing' });

    const done = await u.complete();
    if (!done.ok) throw new Error(`${done.code}: ${done.reason}`);
    expect(u.h.blobs.objects.get(u.keys[0]!)!.bytes).toEqual(gguf(0xbb));
    const digest = await compositePartDigest([await sha256HexBytes(gguf(0xbb))], sha256Bytes);
    expect(done.artifact.manifest.files[0]!.sha256).toBe(digest);
    // A's refusal is one span; nothing else failed.
    expect(u.h.spans.spans.filter((s) => s.span.error)).toHaveLength(1);
  });

  it('regression: late success on a LATER file of a bundle does not cost the whole upload', async () => {
    const model = evermindBytes();
    const tokenizer = jsonBytes({ vocab: {}, merges: [] });
    const u = await open([{ path: 'model.evermind', bytes: model.byteLength }, { path: 'tokenizer.json', bytes: tokenizer.byteLength }], 'evermind');
    expect((await u.send(partBody(model))).ok).toBe(true);
    const slow = slowBody(tokenizer);
    const a = u.send(slow.body, 'tokenizer.json');
    await settle();
    u.advance(STALE);
    expect((await u.send(partBody(tokenizer), 'tokenizer.json')).ok).toBe(true);
    slow.finish();
    expect((await a).ok).toBe(false);
    expect(await u.complete()).toMatchObject({ ok: true });
  });

  it('regression: late failure — A\'s connection drops after B committed; B\'s part and slot are untouched', async () => {
    const u = await open();
    const slow = slowBody(gguf(0xaa));
    const a = u.send(slow.body);
    await settle();
    u.advance(STALE);
    expect((await u.send(partBody(gguf(0xbb)))).ok).toBe(true);
    slow.disconnect();
    expect(await a).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await u.complete()).toMatchObject({ ok: true });
    expect(u.h.blobs.objects.get(u.keys[0]!)!.bytes).toEqual(gguf(0xbb));
  });

  it('regression: stale takeover — A finishes while B still streams; A stores nothing and B keeps the slot', async () => {
    const u = await open();
    const [first, second] = [slowBody(gguf(0xaa)), slowBody(gguf(0xbb))];
    const a = u.send(first.body);
    await settle();
    u.advance(STALE);
    const b = u.send(second.body);
    await settle();
    first.finish();
    expect(await a).toMatchObject({ ok: false, code: 'upload_completing' });
    expect([...u.h.multipart.open.values()][0]!.parts.size).toBe(0);
    expect(u.h.sessions.reservedBy()).toHaveLength(1);
    second.finish();
    expect(await b).toMatchObject({ ok: true });
    expect(await u.complete()).toMatchObject({ ok: true });
    expect(u.h.blobs.objects.get(u.keys[0]!)!.bytes).toEqual(gguf(0xbb));
  });

  it('regression: a slow writer nobody took over is still stored, however long its bytes took', async () => {
    const u = await open();
    const slow = slowBody(gguf(0xaa));
    const a = u.send(slow.body);
    await settle();
    u.advance(STALE);
    slow.finish();
    expect(await a).toMatchObject({ ok: true });
    expect(await u.complete()).toMatchObject({ ok: true });
  });

  it('regression: the last bytes renew the reservation, so nobody takes the slot over while R2 stores the part', async () => {
    const u = await open();
    const slow = slowBody(gguf(0xaa));
    const commit = deferred();
    u.h.multipart.beforePartStored = () => commit.promise;
    const a = u.send(slow.body);
    await settle();
    u.advance(COMPLETE_CLAIM_STALE_MS - 1000);
    slow.finish();
    await settle();
    // Stale by the time A reserved, not by the time its last bytes went.
    u.advance(2000);
    expect(await u.send(partBody(gguf(0xbb)))).toMatchObject({ ok: false, code: 'upload_completing' });
    commit.resolve();
    expect(await a).toMatchObject({ ok: true });
    expect(await u.complete()).toMatchObject({ ok: true });
  });

  it('a store that takes longer than the whole reservation to commit is REFUSED at complete, never stored wrong; on the FIRST file a re-send recovers', async () => {
    const u = await open();
    const a = await sendUncommitted(u, gguf(0xaa));
    u.advance(STALE);
    expect((await u.send(partBody(gguf(0xbb)))).ok).toBe(true);
    a.commit();
    expect(await a.answer).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(await u.complete()).toMatchObject({ ok: false, code: 'incomplete_upload', path: 'model.gguf' });
    expect(u.h.blobs.objects.size).toBe(0);
    expect((await u.send(partBody(gguf(0xbb)))).ok).toBe(true);
    expect(await u.complete()).toMatchObject({ ok: true });
    expect(u.h.blobs.objects.get(u.keys[0]!)!.bytes).toEqual(gguf(0xbb));
  });

  it('the same slow store on a LATER file ends the upload: the first file\'s multipart upload is already spent, so nothing is registered or left behind', async () => {
    const model = evermindBytes();
    const tokenizer = jsonBytes({ vocab: {}, merges: [] });
    const u = await open([{ path: 'model.evermind', bytes: model.byteLength }, { path: 'tokenizer.json', bytes: tokenizer.byteLength }], 'evermind');
    expect((await u.send(partBody(model))).ok).toBe(true);
    const a = await sendUncommitted(u, tokenizer, 'tokenizer.json');
    u.advance(STALE);
    expect((await u.send(partBody(tokenizer), 'tokenizer.json')).ok).toBe(true);
    a.commit();
    expect(await a.answer).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(await u.complete()).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(u.h.multipart.completed).toEqual([u.keys[0]]);
    expect(u.h.blobs.objects.size).toBe(0);
    expect(u.h.repo.rows.size).toBe(0);
    // No re-send recovers it: the client opens a new upload.
    expect(await u.send(partBody(tokenizer), 'tokenizer.json')).toMatchObject({ ok: false, code: 'upload_not_found' });
  });
});

describe('a lost answer or a dead writer leaves the part retryable', () => {
  it('regression: R2 stored the part but its answer was lost: the slot is released and the re-sent part completes', async () => {
    const u = await open();
    const upload = u.h.multipart.uploadPart.bind(u.h.multipart);
    u.h.multipart.uploadPart = async (...args) => { await upload(...args); throw new Error('network lost'); };
    expect(await u.send(partBody(gguf(0xaa)))).toMatchObject({ ok: false, code: 'storage_failed' });
    u.h.multipart.uploadPart = upload;
    expect(u.h.sessions.reservedBy()).toEqual([]);
    expect((await u.send(partBody(gguf(0xaa)))).ok).toBe(true);
    expect(await u.complete()).toMatchObject({ ok: true });
  });

  it('regression: the reservation committed but its answer was lost: the slot is given up, not stuck until it goes stale', async () => {
    const u = await open();
    const reserve = u.h.sessions.reservePart.bind(u.h.sessions);
    u.h.sessions.reservePart = async (...args) => { await reserve(...args); throw new Error('db answer lost'); };
    expect(await u.send(partBody(gguf(0xaa)))).toMatchObject({ ok: false, code: 'storage_failed' });
    u.h.sessions.reservePart = reserve;
    expect(await u.send(partBody(gguf(0xaa)))).toMatchObject({ ok: true });
  });

  it('the part was committed but its answer was lost: the committed part stays and completes', async () => {
    const u = await open();
    const put = u.h.sessions.putPart.bind(u.h.sessions);
    u.h.sessions.putPart = async (...args) => { await put(...args); throw new Error('db answer lost'); };
    expect(await u.send(partBody(gguf(0xaa)))).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(await u.complete()).toMatchObject({ ok: true });
  });

  it('regression: a reservation its writer never released refuses a retry until it is stale, then gives way', async () => {
    const u = await open();
    const session = [...u.h.sessions.rows.keys()][0]!;
    // The request died with its isolate: nothing abandoned the slot.
    await u.h.sessions.reservePart({ tenantId: 7, uploadId: session, path: 'model.gguf', partNumber: 1, writerId: 'dead' }, new Date(START.getTime() - COMPLETE_CLAIM_STALE_MS));
    expect(await u.send(partBody(gguf(0xbb)))).toMatchObject({ ok: false, code: 'upload_completing' });
    u.advance(STALE);
    expect(await u.send(partBody(gguf(0xbb)))).toMatchObject({ ok: true });
    expect(await u.complete()).toMatchObject({ ok: true });
  });
});
