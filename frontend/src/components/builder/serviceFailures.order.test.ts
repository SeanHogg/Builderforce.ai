import { describe, expect, it, vi } from 'vitest';
import type { RunLogLine, RunService } from '@/lib/runTarget/runTarget';
import { createServiceFailureTracker, narrateServiceFailures, readServiceFailures } from './serviceFailures';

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

describe('readServiceFailures', () => {
  it('regression: resolves the cause first even when its log tail finishes reading LAST', async () => {
    const services: RunService[] = [
      { id: 'web', state: 'failed', previewable: true, error: `Dependency "install-web" is not available: ${REFUSAL}`, failedPhase: 'dependency' },
      { id: 'install-web', state: 'failed', previewable: false, error: 'Exited with code 1.', failedPhase: 'exit', installStep: true },
    ];
    const session = { logs: (id: string) => (id === 'install-web' ? slowLog(id, REFUSAL, 60) : emptyLog()) };
    const failed = await readServiceFailures(createServiceFailureTracker(), session, services);
    expect(failed.map(([failure, lines]) => [failure.serviceId, lines])).toEqual([['install-web', [REFUSAL]], ['web', []]]);
  });

  it('regression: the terminal still gets each failure and the tool\'s own words (narration moved out of the render closure)', () => {
    const log = { error: vi.fn(), raw: vi.fn() };
    narrateServiceFailures(log as never, [
      [{ serviceId: 'install-web', reason: 'Exited with code 1.', failure: { source: 'build', message: 'Exited with code 1.' } }, [REFUSAL]],
      [{ serviceId: 'api', failure: { source: 'build', message: 'The api service failed to start.' } }, []],
    ]);
    expect(log.error).toHaveBeenNthCalledWith(1, 'serviceFailed', { service: 'install-web', message: 'Exited with code 1.' });
    expect(log.error).toHaveBeenNthCalledWith(2, 'serviceFailedNoReason', { service: 'api' });
    expect(log.raw).toHaveBeenCalledTimes(1);
    expect(log.raw).toHaveBeenCalledWith(`  ${REFUSAL}\r\n`);
  });

  it('leaves out a failure a new run made stale while the tails were read', async () => {
    const tracker = createServiceFailureTracker();
    const services: RunService[] = [{ id: 'api', state: 'failed', previewable: true, error: 'boom' }];
    const pending = readServiceFailures(tracker, { logs: (id) => slowLog(id, 'x', 30) }, services);
    tracker.reset();
    expect(await pending).toEqual([]);
  });
});
