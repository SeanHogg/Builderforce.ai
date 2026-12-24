/**
 * R2 implementation of the `ArtifactMultipartStore` port (the chunked artifact upload), over the
 * same UPLOADS bucket as `R2ArtifactBlobStore`, so a completed file sits exactly where a small
 * upload's would.
 *
 * `uploadPart` runs the request body through ONE chain: body → {@link hashingTap} (each chunk is
 * written to `crypto.DigestStream`, the Workers runtime's incremental SHA-256, then passed on) →
 * `FixedLengthStream` (R2 needs a stream of known length; a body shorter or longer than declared
 * errors it) → R2. Backpressure holds end to end — no `tee()` branch buffers behind a slower one —
 * the part's digest is of exactly the bytes R2 stored, and the part is never held whole in the
 * isolate. (Part 1's head is kept upstream, by `keepHead` in `uploadPart.ts`.)
 */
import type { ArtifactMultipartStore, ArtifactStoredPart, ArtifactUploadedPart } from '../../application/modelArtifacts/artifactRepository';
import { bytesToHex } from '../../domain/shared/bytes';
import { hashingTap } from './hashingTap';

export class R2ArtifactMultipartStore implements ArtifactMultipartStore {
  constructor(private readonly bucket: R2Bucket) {}

  async create(key: string, contentType: string): Promise<{ uploadId: string }> {
    const upload = await this.bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
    return { uploadId: upload.uploadId };
  }

  async uploadPart(key: string, uploadId: string, partNumber: number, body: ReadableStream<Uint8Array>, bytes: number): Promise<ArtifactStoredPart> {
    const sink = new crypto.DigestStream('SHA-256');
    const chain = body.pipeThrough(hashingTap(sink.getWriter())).pipeThrough(new FixedLengthStream(bytes));
    const part = await this.bucket.resumeMultipartUpload(key, uploadId).uploadPart(partNumber, chain);
    return { partNumber: part.partNumber, etag: part.etag, sha256: bytesToHex(await sink.digest) };
  }

  async complete(key: string, uploadId: string, parts: readonly ArtifactUploadedPart[]): Promise<void> {
    await this.bucket.resumeMultipartUpload(key, uploadId).complete(parts.map((p) => ({ partNumber: p.partNumber, etag: p.etag })));
  }

  async abort(key: string, uploadId: string): Promise<void> {
    await this.bucket.resumeMultipartUpload(key, uploadId).abort();
  }
}
