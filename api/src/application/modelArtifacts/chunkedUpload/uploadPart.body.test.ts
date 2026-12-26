/**
 * Who owns a part's request body, and when (M5): `uploadPart` reads it only once the slot is reserved,
 * and gives it up (cancelling its source) on a refusal, a storage failure or a lost connection, with
 * ONE failure span each time.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARTIFACT_HEADER_BYTES } from '@builderforce/model-artifact';
import { ggufBytes } from '../modelArtifactFakes.testUtil';
import { chunkedHarness, partBody } from './chunkedUploadFakes.testUtil';
import { claimStaleBefore } from './chunkedUploadPolicy';
import { initUpload } from './initUpload';
import { PartBody } from './partBody';
import { uploadPart } from './uploadPart';

const USER = { tenantId: 7, jobId: null } as const;
const NOW = new Date('2026-12-24T01:00:00Z');
const SIZE = 2048;

function gguf(size = SIZE): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set(ggufBytes('qwen3'));
  for (let i = 4096; i < size; i += 4096) bytes[i] = i % 251;
  return bytes;
}

/** A request body that records what became of it; `end: false` leaves it waiting for its last byte. */
function watched(bytes: Uint8Array, end = true) {
  const seen = { pulls: 0, cancelled: 0 };
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) { controller = c; },
    pull(c) {
      seen.pulls += 1;
      if (seen.pulls === 1) return c.enqueue(bytes.slice(0, -1));
      if (!end) return new Promise<void>(() => {});
      c.enqueue(bytes.slice(-1));
      c.close();
    },
    cancel() { seen.cancelled += 1; },
  }, { highWaterMark: 0 });
  return { seen, body, fail: (err: Error) => controller.error(err) };
}

async function open(size = SIZE) {
  const h = chunkedHarness(NOW);
  const o = await initUpload(h.deps, { ...USER, createdBy: 'user-1', format: 'gguf', files: [{ path: 'model.gguf', bytes: size }], traceId: 'c'.repeat(32) });
  if (!o.ok) throw new Error(o.reason);
  h.spans.spans.length = 0;
  const send = (body: ReadableStream<Uint8Array>, bytes = size) => uploadPart(h.deps, { ...USER, uploadId: o.uploadId, path: 'model.gguf', partNumber: 1, body, bytes });
  return { h, uploadId: o.uploadId, send, store: vi.spyOn(h.multipart, 'uploadPart') };
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

afterEach(() => vi.restoreAllMocks());

describe('uploadPart owns the request body', () => {
  it('regression: a busy reservation performs no storage call, and its body is cancelled unread with no transform built', async () => {
    const u = await open();
    await u.h.sessions.reservePart({ tenantId: 7, uploadId: u.uploadId, path: 'model.gguf', partNumber: 1, writerId: 'other' }, claimStaleBefore(NOW));
    const pipe = vi.spyOn(ReadableStream.prototype, 'pipeThrough');
    const { body, seen } = watched(gguf());
    expect(await u.send(body)).toMatchObject({ ok: false, code: 'upload_completing' });
    expect(u.store).not.toHaveBeenCalled();
    expect(pipe).not.toHaveBeenCalled();
    expect(body.locked).toBe(false);
    expect(seen).toEqual({ pulls: 0, cancelled: 1 });
    expect(u.h.sessions.reservedBy()).toEqual(['other']);
    expect(u.h.spans.spans).toHaveLength(1);
  });

  it('regression: a reservation that throws leaves no abandoned transform either', async () => {
    const u = await open();
    u.h.sessions.reservePart = async () => { throw new Error('db down'); };
    const { body, seen } = watched(gguf());
    expect(await u.send(body)).toMatchObject({ ok: false, code: 'storage_failed' });
    expect(u.store).not.toHaveBeenCalled();
    expect(body.locked).toBe(false);
    expect(seen).toEqual({ pulls: 0, cancelled: 1 });
    expect(u.h.spans.spans).toHaveLength(1);
  });

  it('regression: a session lookup that throws cancels the body once and rejects with its own error, with no storage call', async () => {
    const u = await open();
    const down = new Error('db down');
    u.h.sessions.findForTenant = async () => { throw down; };
    const { body, seen } = watched(gguf());
    await expect(u.send(body)).rejects.toBe(down);
    expect(u.store).not.toHaveBeenCalled();
    expect(body.locked).toBe(false);
    expect(seen).toEqual({ pulls: 0, cancelled: 1 });
    // The trace is unknown: no span claims this failure for a journey.
    expect(u.h.spans.spans).toHaveLength(0);
  });

  it('regression: a body given up twice is cancelled once', async () => {
    const { body, seen } = watched(gguf());
    const cancel = vi.spyOn(body, 'cancel');
    const part = new PartBody(body);
    part.discard('first');
    part.discard('second');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(seen.cancelled).toBe(1);
  });

  it('regression: a refusal before the reservation cancels the body too', async () => {
    const u = await open();
    const { body, seen } = watched(gguf());
    expect(await u.send(body, SIZE + 1)).toMatchObject({ ok: false, code: 'invalid_part' });
    expect(seen).toEqual({ pulls: 0, cancelled: 1 });
  });

  it('regression: a store that fails with the body half read, or unread, cancels its source and releases this writer', async () => {
    for (const readFirst of [true, false]) {
      const u = await open();
      let inStore: string[] = [];
      let given!: ReadableStream<Uint8Array>;
      u.store.mockImplementation(async (_key, _id, _n, body) => {
        given = body;
        inStore = u.h.sessions.reservedBy();
        if (readFirst) await body.getReader().read();
        throw new Error('r2 down');
      });
      const { body, seen } = watched(gguf(), false);
      expect(await u.send(body)).toMatchObject({ ok: false, code: 'storage_failed' });
      await settle();
      expect(seen.cancelled).toBe(1);
      if (!readFirst) await expect(given.getReader().read()).rejects.toThrow('the part could not be stored');
      expect(inStore).toHaveLength(1);
      expect(u.h.sessions.reservedBy()).toEqual([]);
      expect(u.h.spans.spans).toHaveLength(1);
      // The slot is free: the same part can be sent again at once.
      u.store.mockRestore();
      expect(await u.send(partBody(gguf()).body)).toMatchObject({ ok: true });
    }
  });

  it('regression: a client that disconnects mid-part releases the slot, stores nothing and writes one span', async () => {
    const u = await open();
    const { body, fail } = watched(gguf(), false);
    const sent = u.send(body);
    await settle();
    fail(new Error('client went away'));
    expect(await sent).toMatchObject({ ok: false, code: 'storage_failed' });
    expect([...u.h.multipart.open.values()][0]!.parts.size).toBe(0);
    expect(u.h.sessions.reservedBy()).toEqual([]);
    expect(u.h.spans.spans).toHaveLength(1);
  });

  it('regression: a stored part 1 keeps exactly the header budget, and every byte is stored', async () => {
    const size = ARTIFACT_HEADER_BYTES + 5000;
    const u = await open(size);
    const bytes = gguf(size);
    expect(await u.send(partBody(bytes).body)).toMatchObject({ ok: true });
    const header = (await u.h.sessions.readHeader(u.uploadId, 'model.gguf'))!;
    expect(header.byteLength).toBe(ARTIFACT_HEADER_BYTES);
    expect(Buffer.from(header).equals(Buffer.from(bytes.subarray(0, ARTIFACT_HEADER_BYTES)))).toBe(true);
    const stored = [...u.h.multipart.open.values()][0]!.parts.get(1)!.bytes;
    expect(Buffer.from(stored).equals(Buffer.from(bytes))).toBe(true);
    expect(u.h.spans.spans).toHaveLength(0);
  });
});
