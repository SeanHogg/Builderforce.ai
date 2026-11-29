/**
 * Callback-to-async-iterable queue — THE one adapter between a producer that reports
 * values through callbacks (wllama's `onNewToken`, `BfiEngine.chat`'s chunk callback)
 * while one promise runs, and a consumer that wants an `AsyncIterable<T>`.
 *
 * Generic over the item; knows nothing of tokens, chunks or engines. A producer calls
 * `push` per value, then `end` (clean finish) or `fail` (it errored); the consumer
 * drains whatever was queued, then finishes or throws. A consumer that stops early
 * (a `break`, a cancelled body) runs `onClose`, which is where the producer is aborted.
 * There is no back-pressure: engines generate at their own pace and the queue is
 * bounded by the turn.
 */

export interface PushStream<T> {
  push(value: T): void;
  /** No more values; the iterator drains the queue then finishes. */
  end(): void;
  /** The producer failed; the iterator drains the queue then throws. */
  fail(error: unknown): void;
  /** Single-consumer iterable. `onClose` runs if the consumer stops early. */
  iterate(onClose?: () => void): AsyncIterable<T>;
}

export function createPushStream<T>(): PushStream<T> {
  const queue: T[] = [];
  let wake: (() => void) | undefined;
  let finished = false;
  let failure: { error: unknown } | undefined;

  const notify = () => {
    const w = wake;
    wake = undefined;
    w?.();
  };

  return {
    push(value) {
      if (finished) return;
      queue.push(value);
      notify();
    },
    end() {
      finished = true;
      notify();
    },
    fail(error) {
      if (finished) return;
      failure = { error };
      finished = true;
      notify();
    },
    iterate(onClose) {
      return (async function* () {
        try {
          for (;;) {
            while (queue.length) yield queue.shift() as T;
            if (failure) throw failure.error;
            if (finished) return;
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
        } finally {
          if (!finished) {
            finished = true;
            queue.length = 0;
            onClose?.();
          }
        }
      })();
    },
  };
}
