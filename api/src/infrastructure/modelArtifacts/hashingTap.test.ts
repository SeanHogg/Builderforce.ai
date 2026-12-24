import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashingTap } from './hashingTap';
import { R2ArtifactMultipartStore } from './r2ArtifactMultipartStore';
import { sha256HexBytes } from '../../domain/shared/hash';
import { bytesToHex } from '../../domain/shared/bytes';

const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5]), new Uint8Array([6, 7, 8, 9])];
const whole = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);

function streamOf(parts: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(p);
      controller.close();
    },
  });
}

/** A digest sink (the Workers `DigestStream` shape): collects what was written, digests on close. */
class CollectingDigest extends WritableStream<Uint8Array> {
  readonly seen: Uint8Array[];
  readonly digest: Promise<ArrayBuffer>;
  constructor() {
    let settle!: (v: ArrayBuffer) => void;
    const digest = new Promise<ArrayBuffer>((r) => { settle = r; });
    const seen: Uint8Array[] = [];
    super({
      write(chunk) { seen.push(chunk); },
      async close() {
        const all = new Uint8Array(seen.reduce((n, c) => n + c.byteLength, 0));
        let at = 0;
        for (const c of seen) { all.set(c, at); at += c.byteLength; }
        settle(await crypto.subtle.digest('SHA-256', all));
      },
    });
    this.seen = seen;
    this.digest = digest;
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('hashingTap', () => {
  it('regression: passes every chunk on in order and the digest sees exactly those bytes', async () => {
    const sink = new CollectingDigest();
    const out: Uint8Array[] = [];
    await streamOf(chunks).pipeThrough(hashingTap(sink.getWriter())).pipeTo(new WritableStream({ write(c) { out.push(c); } }));
    expect(out).toEqual(chunks);
    expect(sink.seen).toEqual(chunks);
    expect(bytesToHex(new Uint8Array(await sink.digest))).toBe(await sha256HexBytes(whole));
  });
});

describe('R2ArtifactMultipartStore.uploadPart — one chain, no tee', () => {
  it('regression: R2 receives the chunks in order and the stored sha256 is of those bytes', async () => {
    vi.stubGlobal('crypto', Object.assign(Object.create(globalThis.crypto), { DigestStream: CollectingDigest, subtle: globalThis.crypto.subtle }));
    vi.stubGlobal('FixedLengthStream', class extends TransformStream<Uint8Array, Uint8Array> { constructor(_n: number) { super(); } });
    const received: Uint8Array[] = [];
    const bucket = {
      resumeMultipartUpload: () => ({
        async uploadPart(partNumber: number, body: ReadableStream<Uint8Array>) {
          await body.pipeTo(new WritableStream({ write(c) { received.push(c); } }));
          return { partNumber, etag: 'etag-1' };
        },
      }),
    } as unknown as R2Bucket;
    const teeSpy = vi.spyOn(ReadableStream.prototype, 'tee');
    const stored = await new R2ArtifactMultipartStore(bucket).uploadPart('k', 'u', 1, streamOf(chunks), whole.byteLength);
    expect(received).toEqual(chunks);
    expect(stored).toEqual({ partNumber: 1, etag: 'etag-1', sha256: await sha256HexBytes(whole) });
    expect(teeSpy).not.toHaveBeenCalled();
    teeSpy.mockRestore();
  });
});
