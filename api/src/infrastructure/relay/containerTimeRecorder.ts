import { billableMinutes, type ContainerSpan } from '../../application/runtime/containerMinutes';
import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';

/**
 * The container-minute recorder: the pair of lifecycle hooks (`onStart`, `onStop`) that turns
 * a container's running time into one {@link ContainerSpan} for a sink to write.
 *
 * The start instant is kept in the object's own storage (one write per start, none per
 * request), so a stop that arrives after the object was evicted still knows when its
 * container began. A stop with no recorded start records nothing: under-counting a span is
 * the safe error, charging for one that never began is not.
 *
 * The recorder is a port: the sink decides where a span goes (the ledger, see
 * `recordContainerMinutes`), and a failure in either half is REPORTED, never thrown into the
 * container's own lifecycle.
 */

/** Storage key holding the instant the current container started. */
export const CONTAINER_STARTED_AT_KEY = 'containerStartedAtMs';

export interface ContainerTimeSink {
  record(span: ContainerSpan): Promise<unknown>;
}

type SpanStorage = Pick<DurableObjectStorage, 'get' | 'put' | 'delete'>;

export interface ContainerTimeRecorder {
  /** The container began running. Keeps the EARLIEST start of an uninterrupted run. */
  started(): Promise<void>;
  /** The container stopped: write the span, then forget the start. */
  stopped(): Promise<void>;
}

export function createContainerTimeRecorder(deps: {
  storage: SpanStorage;
  sink: ContainerTimeSink;
  /** The container class's label, copied onto every span. */
  kind: string;
  /** The Durable Object's name, when it has one. */
  instance: () => string | null;
  reportError: DurableErrorReporter;
  now?: () => number;
}): ContainerTimeRecorder {
  const now = deps.now ?? Date.now;
  return {
    async started() {
      try {
        if ((await deps.storage.get<number>(CONTAINER_STARTED_AT_KEY)) === undefined) {
          await deps.storage.put(CONTAINER_STARTED_AT_KEY, now());
        }
      } catch (error) {
        deps.reportError(error, { operation: 'containerTime.started', level: 'warning' });
      }
    },
    async stopped() {
      try {
        const startedAtMs = await deps.storage.get<number>(CONTAINER_STARTED_AT_KEY);
        if (startedAtMs === undefined) return;
        const stoppedAtMs = now();
        // Forget the start FIRST: a sink that throws must not make the next stop re-bill this span.
        await deps.storage.delete(CONTAINER_STARTED_AT_KEY);
        await deps.sink.record({
          kind: deps.kind,
          instance: deps.instance(),
          startedAtMs,
          stoppedAtMs,
          minutes: billableMinutes(startedAtMs, stoppedAtMs),
        });
      } catch (error) {
        deps.reportError(error, { operation: 'containerTime.stopped', level: 'warning' });
      }
    },
  };
}
