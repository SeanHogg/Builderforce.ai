import { describe, expect, it } from 'vitest';
import type { ServiceSnapshot } from '@seanhogg/builderforce-webcontainers/app';
import { toRunService } from './browserRunSession';

const snapshot = (over: Partial<ServiceSnapshot>): ServiceSnapshot =>
  ({ id: 'install-web', type: 'application', runtime: 'node', role: 'frontend', state: 'failed', restarts: 0, ...over }) as ServiceSnapshot;

describe('toRunService — why a service failed', () => {
  it('regression: carries the failure phase, so a service that waited on a failed dependency reads as fallout', () => {
    const service = toRunService(snapshot({
      id: 'web',
      error: { serviceId: 'web', phase: 'dependency', message: 'Dependency "install-web" is not available: x', willRestart: false },
    }));
    expect(service.failedPhase).toBe('dependency');
    expect(service.error).toBe('Dependency "install-web" is not available: x');
  });

  it('a stop is not a failure phase, and no error means no phase', () => {
    expect(toRunService(snapshot({ error: { serviceId: 'web', phase: 'stopped', message: 'Stopped before it started.', willRestart: false } })).failedPhase).toBeUndefined();
    expect(toRunService(snapshot({ state: 'running' })).failedPhase).toBeUndefined();
  });

  it('regression: a service whose spec command is a package install is the run\'s install step', () => {
    expect(toRunService(snapshot({}), true, 'npm install --no-audit').installStep).toBe(true);
    expect(toRunService(snapshot({ id: 'web' }), true, 'npx ng serve --port 5173').installStep).toBeUndefined();
    expect(toRunService(snapshot({ id: 'web' })).installStep).toBeUndefined();
    // regression: a service that installs THEN serves is not the install step.
    expect(toRunService(snapshot({ id: 'web' }), true, 'npm install && npm run dev').installStep).toBeUndefined();
  });
});
