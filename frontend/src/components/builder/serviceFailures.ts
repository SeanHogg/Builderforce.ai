import type { BuildFailureInput } from '@/lib/buildDiagnostics';
import type { RunLogLine, RunService } from '@/lib/runTarget/runTarget';
import { readLogTail } from '@/lib/runTarget/runtimeTools/logTail';

/** How many of a failed service's last output lines its failure carries: enough to show npm's own error. */
export const FAILURE_OUTPUT_LINES = 20;

/** A service of the held run that failed, reported once. */
export interface ServiceFailure {
  serviceId: string;
  /** The service's own error as the runtime gave it; absent when it gave none (the terminal then says so in the person's language). */
  reason?: string;
  /** The Problems entry: what the preview's "stopped" card, Fix with Brain and a repair turn read. */
  failure: BuildFailureInput;
}

export interface ServiceFailureTracker {
  /** The failures new since the last call for this session. */
  report(session: object | undefined, services: readonly RunService[]): ServiceFailure[];
  /** A run is starting and Problems was cleared: whatever is still failed is reported again. */
  reset(): void;
  /** The failure is still this run's (no reset or new session since it was reported): a late read of its output may record it. */
  isCurrent(failure: ServiceFailure): boolean;
}

/**
 * The failed services of a manifest run (`builderforce.json`), each reported once per run.
 *
 * A manifest run fails service by service: the error lives on the run session (`RunService.error`), not in
 * the terminal and not in the build diagnostics. The workspace turned that into the preview's "stopped" card
 * ("the terminal shows why") while the terminal and Problems stayed empty, so nobody — the person or the
 * Brain — could see why. The caller records each failure returned here in both places.
 *
 * A new session, or a run starting (`reset`), starts a new report; a service that recovers and fails again is
 * reported again.
 */
export function createServiceFailureTracker(): ServiceFailureTracker {
  let run: object | undefined;
  let reported = new Map<string, string>();
  const reset = () => { reported = new Map(); };
  const report = (session: object | undefined, services: readonly RunService[]): ServiceFailure[] => {
    if (session !== run) {
      run = session;
      reset();
    }
    const fresh: ServiceFailure[] = [];
    for (const service of services) {
      if (service.state !== 'failed') {
        reported.delete(service.id);
        continue;
      }
      const reason = service.error?.trim() || undefined;
      // Agent-facing (like the other recorded build failures): the service's own words, verbatim.
      const message = reason ?? `The ${service.label ?? service.id} service failed to start.`;
      if (reported.get(service.id) === message) continue;
      reported.set(service.id, message);
      fresh.push({
        serviceId: service.id,
        ...(reason ? { reason } : {}),
        failure: {
          source: 'build',
          command: `application start (${service.id})`,
          message: message.split('\n')[0] ?? message,
          detail: message,
        },
      });
    }
    return fresh;
  };
  const isCurrent = (failure: ServiceFailure) => reported.get(failure.serviceId) === failure.failure.detail;
  return { report, reset, isCurrent };
}

/**
 * The Problems entry with the service's last output lines appended to its detail, so the stopped card and the Brain read
 * WHY it failed — npm's own error — rather than only "Exited with code 1.". No output ⇒ unchanged.
 */
export function failureWithOutput(failure: BuildFailureInput, output: readonly string[]): BuildFailureInput {
  if (!output.length) return failure;
  return { ...failure, detail: `${failure.detail ?? failure.message}\n\nLast output:\n${output.join('\n')}` };
}

/** A failed service's last output lines, read from its log (history, then let go). An unreadable log ⇒ none. */
export async function serviceOutputTail(logs: ReadableStream<RunLogLine>, lines = FAILURE_OUTPUT_LINES): Promise<string[]> {
  try {
    return (await readLogTail(logs, lines))
      .filter((line) => line.source !== 'runtime')
      .map((line) => line.text.trimEnd())
      .filter(Boolean);
  } catch {
    // error-logging: the failure itself is still reported, without its output; the log stream is only extra evidence.
    return [];
  }
}
