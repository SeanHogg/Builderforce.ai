import { withinModelLimit } from '../modelLimits';

/**
 * The bytes of a downloaded model file, for every host that reads one. They are counted as they arrive, already unpacked, and the
 * download ends with `ModelRefused` at the first part over `MODEL_LIMITS.bytes`: what the server says about the size is not asked.
 * `signal` ends it too, with its own reason.
 */
export async function modelFileBytes(response: Response, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (!response.body) {
    signal?.throwIfAborted();
    return new ArrayBuffer(0);
  }
  // A signal that has aborted already is not asked about first: the pipe below cancels the body for it, as for a later one.
  let total = 0;
  let refusal: unknown;
  const counted = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(part, out) {
      total += part.byteLength;
      try {
        withinModelLimit('bytes', total);
      } catch (error) {
        refusal = error;
        throw error;
      }
      out.enqueue(part);
    },
  });
  try {
    return await new Response(response.body.pipeThrough(counted, signal ? { signal } : {})).arrayBuffer();
  } catch (error) {
    signal?.throwIfAborted();
    // A browser may report the end of a stream in its own words: ours is the one the person can be told.
    throw refusal ?? error;
  }
}
