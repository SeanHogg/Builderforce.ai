import { describe, expect, it } from 'vitest';
import { fixtureView } from '@/test/environmentFixtures';
import { allServicesStopped, overlayEnvironmentState } from './environmentState';
import type { RunService } from './runTarget';

const ALL_STOPPED = [
  { id: 'db', state: 'stopped', restarts: 0 },
  { id: 'migrate', state: 'stopped', restarts: 0 },
  { id: 'api', state: 'stopped', restarts: 0 },
  { id: 'web', state: 'stopped', restarts: 0 },
] as const;

const WEB_LIVE: RunService = { id: 'web', label: 'web', state: 'live', previewable: true, formFactor: 'phone', url: 'https://web.test' };

describe('overlayEnvironmentState', () => {
  it('keeps the session list when there is no environment', () => {
    expect(overlayEnvironmentState([WEB_LIVE], undefined)).toEqual([WEB_LIVE]);
  });

  it('takes state and error from the view and keeps the preview-only metadata from the session', () => {
    const view = fixtureView([{ id: 'web', state: 'failed', restarts: 0, lastError: { phase: 'run', message: 'exited 1', at: 1, willRestart: false } }] as never);
    const [web] = overlayEnvironmentState([WEB_LIVE], view);
    expect(web).toMatchObject({ id: 'web', state: 'failed', error: 'exited 1', previewable: true, formFactor: 'phone', url: 'https://web.test' });
  });

  it('drops a stale session error once the view says the service is fine', () => {
    const view = fixtureView([{ id: 'web', state: 'running', restarts: 0, port: 5173 }] as never);
    const [web] = overlayEnvironmentState([{ ...WEB_LIVE, state: 'failed', error: 'old' }], view);
    expect(web?.state).toBe('live');
    expect(web?.error).toBeUndefined();
  });

  it('leaves a service the view does not list as the session has it', () => {
    const extra: RunService = { id: 'extra', state: 'live', previewable: true };
    expect(overlayEnvironmentState([extra], fixtureView([]))).toEqual([extra]);
  });
});

describe('allServicesStopped', () => {
  it('regression: reads the view, not the session, when there is one', () => {
    expect(allServicesStopped([WEB_LIVE], fixtureView(ALL_STOPPED as never))).toBe(true);
    expect(allServicesStopped([{ ...WEB_LIVE, state: 'stopped' }], fixtureView([{ id: 'web', state: 'running', restarts: 0, port: 5173 }] as never))).toBe(false);
  });

  it('falls back to the session list without a view, and is false for no services', () => {
    expect(allServicesStopped([{ ...WEB_LIVE, state: 'stopped' }], undefined)).toBe(true);
    expect(allServicesStopped([WEB_LIVE], undefined)).toBe(false);
    expect(allServicesStopped([], undefined)).toBe(false);
  });
});
