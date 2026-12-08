import { describe, expect, it } from 'vitest';
import { acceptSpecInBrowser, BROWSER_RUNTIMES } from './browserAcceptance';

/** A spec service is a program plus its args, as the blueprint mapping splits a command line. */
const service = (...args: string[]) => ({ id: 'web', type: 'application' as const, runtime: 'expo', root: '/web', command: 'npx', args });

describe('browser acceptance — mobile runtimes', () => {
  it('runs the web target of an Expo app', () => {
    expect(BROWSER_RUNTIMES.expo!(service('expo', 'start', '--web')).ok).toBe(true);
  });

  it('declines a native build with the provider’s reason', () => {
    const verdict = BROWSER_RUNTIMES.expo!(service('expo', 'run:android'));
    expect(verdict).toMatchObject({ ok: false, reason: expect.stringContaining('Android SDK') });
  });
});

describe('browser acceptance — an agents-only app', () => {
  const empty = { projectId: 'p1', services: [] };

  it('declines a spec with no services: there is nothing to run', () => {
    expect(acceptSpecInBrowser(empty)).toEqual({ ok: false, code: 'noBlueprint' });
  });

  it('regression: accepts no services when the manifest declares agents (the agent starter kit)', () => {
    expect(acceptSpecInBrowser(empty, undefined, { agentsOnly: true })).toEqual({ ok: true, spec: empty });
  });
});
