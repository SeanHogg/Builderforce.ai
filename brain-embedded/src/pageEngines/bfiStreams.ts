/**
 * Stream plumbing for the `bfi` engine — split out of `bfiEngine.ts`: the model-bytes
 * reader the engine owns, and the chunk iterator that releases the engine queue.
 */
import { reportPageEngineFailure } from './engineFailure';
import type { ChatCompletionChunk } from './types';

/** The store's byte stream behind a reader this engine owns, so a load that fails
 *  part-way (or never reads to the end) still cancels it — closing the file, or the
 *  bridge read, behind it. */
export function cancellable(source: ReadableStream<Uint8Array>): { stream: ReadableStream<Uint8Array>; cancel(): void } {
  const reader = source.getReader();
  let finished = false;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await reader.read();
      if (next.done) {
        finished = true;
        controller.close();
      } else controller.enqueue(next.value);
    },
    cancel(reason) {
      finished = true;
      return reader.cancel(reason);
    },
  });
  return {
    stream,
    cancel() {
      if (finished) return;
      finished = true;
      void reader.cancel().catch((e: unknown) => reportPageEngineFailure('bfi', 'cancel', e));
    },
  };
}

/** `chunks`, releasing the engine queue when the stream ends — however it ends. */
export async function* releasing(chunks: AsyncGenerator<ChatCompletionChunk>, release: () => void): AsyncGenerator<ChatCompletionChunk> {
  try {
    yield* chunks;
  } finally {
    release();
  }
}
