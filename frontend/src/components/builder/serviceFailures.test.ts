import { describe, expect, it } from 'vitest';
import type { RunService } from '@/lib/runTarget/runTarget';
import { createServiceFailureTracker, failureWithOutput, serviceOutputTail } from './serviceFailures';

const service = (id: string, state: RunService['state'], error?: string): RunService => ({
  id, state, previewable: true, ...(error ? { error } : {}),
});

describe('createServiceFailureTracker', () => {
  it('reports nothing while services start or run', () => {
    const { report } = createServiceFailureTracker();
    expect(report({}, [service('web', 'starting'), service('api', 'live')])).toEqual([]);
  });

  it('reports a failure once per run, and again for a new run', () => {
    const { report } = createServiceFailureTracker();
    const first = {};
    const failed = [service('web', 'failed', 'Cannot find module vite')];
    expect(report(first, failed)).toHaveLength(1);
    expect(report(first, failed)).toEqual([]);
    expect(report({}, failed)).toHaveLength(1);
  });

  it('reports a service that recovered and failed again', () => {
    const { report } = createServiceFailureTracker();
    const session = {};
    report(session, [service('web', 'failed', 'boom')]);
    report(session, [service('web', 'live')]);
    expect(report(session, [service('web', 'failed', 'boom')])).toHaveLength(1);
  });

  it('gives no reason when the runtime gave no error, and names the service for the agent', () => {
    const [failed] = createServiceFailureTracker().report({}, [service('api', 'failed')]);
    expect(failed?.reason).toBeUndefined();
    expect(failed?.failure.message).toBe('The api service failed to start.');
  });

  it('regression: a failed manifest service becomes a Problems entry naming its own error', () => {
    // The preview said "the last change broke the build — the terminal shows why" while Problems said
    // "No problems": the service's error stayed on the run session and was recorded nowhere.
    const [failed] = createServiceFailureTracker().report({}, [
      service('api', 'live'),
      service('web', 'failed', 'Error: listen EADDRINUSE :5173\n    at Server.listen'),
    ]);
    expect(failed?.serviceId).toBe('web');
    expect(failed?.reason).toBe('Error: listen EADDRINUSE :5173\n    at Server.listen');
    expect(failed?.failure).toEqual({
      source: 'build',
      command: 'application start (web)',
      message: 'Error: listen EADDRINUSE :5173',
      detail: 'Error: listen EADDRINUSE :5173\n    at Server.listen',
    });
  });

  it('regression: a re-run that keeps the held session reports its still-failed service again after reset', () => {
    // Try again clears Problems, then `application.start()` keeps a session whose site is live and whose api
    // failed; without a reset the api was "already reported" and Problems stayed empty.
    const tracker = createServiceFailureTracker();
    const session = {};
    const services = [service('web', 'live'), service('api', 'failed', 'boom')];
    expect(tracker.report(session, services)).toHaveLength(1);
    tracker.reset();
    expect(tracker.report(session, services)).toHaveLength(1);
  });

  it('a failure reported before a reset (a new run) is no longer current, so its late output read records nothing', () => {
    const tracker = createServiceFailureTracker();
    const [failed] = tracker.report({}, [service('api', 'failed', 'boom')]);
    expect(tracker.isCurrent(failed!)).toBe(true);
    tracker.reset();
    expect(tracker.isCurrent(failed!)).toBe(false);
  });
});

describe('a failed service carries its last output', () => {
  const lines = (texts: Array<[string, 'runtime' | undefined]>) => new ReadableStream({
    start(controller) {
      for (const [text, source] of texts) controller.enqueue({ serviceId: 'install-web', text, at: 0, ...(source ? { source } : {}) });
      controller.close();
    },
  });

  it('reads the service\'s own output lines, not the runtime\'s notes, and appends them to the Problems detail', async () => {
    const output = await serviceOutputTail(lines([['npm ERR! code ERESOLVE', undefined], ['Failed (exit): Exited with code 1.', 'runtime'], ['   ', undefined]]));
    expect(output).toEqual(['npm ERR! code ERESOLVE']);
    const failure = failureWithOutput({ source: 'build', command: 'application start (install-web)', message: 'Exited with code 1.', detail: 'Exited with code 1.' }, output);
    expect(failure.detail).toBe('Exited with code 1.\n\nLast output:\nnpm ERR! code ERESOLVE');
  });

  it('leaves the failure as it was with no output', () => {
    const failure = { source: 'build' as const, command: 'x', message: 'm' };
    expect(failureWithOutput(failure, [])).toBe(failure);
  });
});
