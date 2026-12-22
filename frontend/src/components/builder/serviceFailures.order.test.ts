import { describe, expect, it } from 'vitest';
import type { RunLogLine, RunService } from '@/lib/runTarget/runTarget';
import { createServiceFailureTracker, recordServiceFailures } from './serviceFailures';

const REFUSAL = 'npm error Installing @angular/cli@19.2.27 was refused: the code scanner blocked it';

/** A log whose one line arrives after `delayMs` — so its tail read finishes later than a quiet log's. */
function slowLog(serviceId: string, text: string, delayMs: number): ReadableStream<RunLogLine> {
  return new ReadableStream({
    start(controller) {
      setTimeout(() => {
        controller.enqueue({ serviceId, text, at: 0 });
        controller.close();
      }, delayMs);
    },
  });
}
const emptyLog = () => new ReadableStream<RunLogLine>({ start(controller) { controller.close(); } });

describe('recordServiceFailures', () => {
  it('regression: records the cause first even when its log tail finishes reading LAST', async () => {
    const services: RunService[] = [
      { id: 'web', state: 'failed', previewable: true, error: `Dependency "install-web" is not available: ${REFUSAL}`, failedPhase: 'dependency' },
      { id: 'install-web', state: 'failed', previewable: false, error: 'Exited with code 1.', failedPhase: 'exit', installStep: true },
    ];
    const session = { logs: (id: string) => (id === 'install-web' ? slowLog(id, REFUSAL, 60) : emptyLog()) };
    const recorded: Array<[string, string[]]> = [];
    await recordServiceFailures(createServiceFailureTracker(), session, services, (failure, lines) => recorded.push([failure.serviceId, lines]));
    expect(recorded).toEqual([['install-web', [REFUSAL]], ['web', []]]);
  });

  it('records nothing for a failure a new run made stale while the tails were read', async () => {
    const tracker = createServiceFailureTracker();
    const services: RunService[] = [{ id: 'api', state: 'failed', previewable: true, error: 'boom' }];
    const recorded: string[] = [];
    const pending = recordServiceFailures(tracker, { logs: (id) => slowLog(id, 'x', 30) }, services, (failure) => recorded.push(failure.serviceId));
    tracker.reset();
    await pending;
    expect(recorded).toEqual([]);
  });
});
