/**
 * Rewrite a vendor SSE stream line by line. A `data:` line can be split across two network chunks, so
 * only COMPLETE lines reach `rewriteLine`; a trailing partial line waits for the rest of it, or the end.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';

export function rewriteSseLines(
  source: ReadableStream<Uint8Array>,
  /** Names the caller in the report of a stream that broke (a client may cancel mid-stream). */
  where: { source: string; operation: string },
  rewriteLine: (line: string) => string,
  /** Called once at the end of the stream, after its last line; `send` appends to it. */
  atEnd?: (send: (text: string) => void) => void,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let pending = '';
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      pending += decoder.decode(chunk, { stream: true });
      const nl = pending.lastIndexOf('\n');
      if (nl === -1) return;
      const ready = pending.slice(0, nl + 1);
      pending = pending.slice(nl + 1);
      controller.enqueue(encoder.encode(ready.split('\n').map(rewriteLine).join('\n')));
    },
    flush(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const rest = pending + decoder.decode();
      if (rest.length > 0) send(rewriteLine(rest));
      atEnd?.(send);
    },
  });
  source.pipeTo(writable).catch((error) => { reportCaughtError(error, where); });
  return readable;
}
