import { describe, expect, it } from 'vitest';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { startLeaves, stopRoots } from './environmentCommands';
import { anyActive, displayState } from './serviceDisplay';

describe('whole-environment commands', () => {
  const view = fixtureView(RUNNING_STATES);

  it('stops the environment through the services that depend on nothing', () => {
    expect(stopRoots(view)).toEqual(['db']);
  });

  it('starts the environment through the services nothing depends on', () => {
    expect(startLeaves(view)).toEqual(['web']);
  });

  it('is active while anything is up or on its way, idle once everything has stopped', () => {
    expect(anyActive(view.services.map(displayState))).toBe(true);
    const stopped = fixtureView(RUNNING_STATES.map((state) => ({ ...state, state: 'stopped' as const })));
    expect(anyActive(stopped.services.map(displayState))).toBe(false);
  });
});
