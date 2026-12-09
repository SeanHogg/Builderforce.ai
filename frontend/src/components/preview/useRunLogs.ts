/**
 * The tail of a run's output, read from the run session's log stream while a logs view is mounted. The ONE log
 * hook: the preview's per-service tail and the Environments console's merged stream both read through it.
 * Bounded (`cap` lines, the oldest dropped and counted) and batched, so replaying a long history is one render.
 * A view is keyed by service, so another service starts a fresh tail.
 */

import { useEffect, useState } from 'react';
import { recordedFailure } from '@/lib/reportError';
import type { RunLogLine, RunSession } from '@/lib/runTarget/runTarget';
import { appendToLogBuffer, EMPTY_LOG_BUFFER, type LogBuffer } from '@/lib/environments/logFilter';

export const LOG_TAIL = 200;

/** How long a burst of lines (the history replayed on open) is gathered before one render. */
export const LOG_FLUSH_MS = 60;

/**
 * `serviceId`: one service's output; `undefined`: every service merged (history first, then live); `null`: nothing
 * to read (no service shown yet).
 */
export function useRunLogs(session: RunSession | null, serviceId: string | null | undefined, cap: number = LOG_TAIL): LogBuffer {
  const [buffer, setBuffer] = useState<LogBuffer>(EMPTY_LOG_BUFFER);

  useEffect(() => {
    setBuffer(EMPTY_LOG_BUFFER);
    // `null` and `''` (no service picked yet) both read nothing: `''` would otherwise open a stream of no service.
    if (!session || serviceId === null || serviceId === '') return;
    const reader = (serviceId === undefined ? session.logs() : session.logs(serviceId)).getReader();
    let reading = true;
    let pending: RunLogLine[] = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      const batch = pending;
      pending = [];
      if (batch.length > 0) setBuffer((previous) => appendToLogBuffer(previous, batch, cap));
    };
    const pump = async (): Promise<void> => {
      while (reading) {
        const { done, value } = await reader.read();
        if (done) return;
        pending.push(value);
        timer ??= setTimeout(flush, LOG_FLUSH_MS);
      }
    };
    // A stream that errors ends the tail (recorded); the lines read so far stay on screen.
    void pump().catch(recordedFailure('Reading the run logs', undefined));
    return () => {
      reading = false;
      if (timer) clearTimeout(timer);
      void reader.cancel().catch(recordedFailure('Closing the run logs', undefined));
    };
  }, [session, serviceId, cap]);

  return buffer;
}
