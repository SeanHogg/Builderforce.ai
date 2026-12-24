/**
 * A pass-through that feeds every chunk to a digest writer BEFORE handing it on, so one stream
 * chain both hashes and stores a part with backpressure end to end: the next chunk is not pulled
 * until the digest has taken this one AND the downstream (R2) has room for it. Unlike `tee()`,
 * nothing is buffered for a slower branch. On end, the digest writer is closed, which settles
 * its digest.
 */
export function hashingTap(digest: WritableStreamDefaultWriter<Uint8Array>): TransformStream<Uint8Array, Uint8Array> {
  return new TransformStream<Uint8Array, Uint8Array>({
    async transform(chunk, controller) {
      await digest.write(chunk);
      controller.enqueue(chunk);
    },
    async flush() {
      await digest.close();
    },
  });
}
