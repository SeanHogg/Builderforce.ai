import { describe, expect, it } from 'vitest';
import type { RunService } from '@/lib/runTarget/runTarget';
import { createServiceFailureTracker } from './serviceFailures';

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
});
