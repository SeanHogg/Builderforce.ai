import { describe, expect, it } from 'vitest';
import { environmentTotals, type EnvironmentSummary } from './environmentSummary';
import { SERVICE_STATE, serviceStateOfRun } from '@/lib/runTarget/serviceStateMap';
import { anyActive, failedCount, type ServiceDisplayState } from './serviceDisplay';

const summary = (...states: ServiceDisplayState[]): EnvironmentSummary => ({
  key: 'k', projectId: '1', target: 'browser', name: null, environment: null, tier: null, managed: true,
  services: states.map((state, index) => ({ id: `s${index}`, state })),
});

describe('environment totals', () => {
  it('counts environments running, services up and services failed across the list', () => {
    const totals = environmentTotals([summary('running', 'ready', 'failed'), summary('stopped', 'stopped'), summary('starting')]);
    expect(totals).toEqual({ running: 2, servicesUp: 2, servicesFailed: 1 });
  });

  it('is running while anything is up or on its way, stopped otherwise', () => {
    expect(anyActive(['stopped', 'failed', 'finished'])).toBe(false);
    expect(anyActive(['stopped', 'stopping'])).toBe(true);
  });

  it('counts the failed services with the one helper the list, the row and the detail share', () => {
    expect(failedCount(['running', 'failed', 'failed', 'stopped'])).toBe(2);
    expect(failedCount([])).toBe(0);
  });
});

describe('serviceStateOfRun', () => {
  it('regression: reads the run states back out of the ONE lifecycle mapping', () => {
    for (const run of ['starting', 'live', 'failed', 'stopped'] as const) {
      expect(SERVICE_STATE[serviceStateOfRun(run)]).toBe(run);
    }
    expect(serviceStateOfRun('live')).toBe('running');
  });
});
