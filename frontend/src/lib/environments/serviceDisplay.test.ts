import { describe, expect, it } from 'vitest';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { groupInOrder } from '@builderforce/agent-tools/run-delta/contract';
import {
  displayState, groupOf, isUp, serviceActions, SERVICE_GROUPS, SERVICE_TONE, stateCounts,
} from './serviceDisplay';
describe('displayState', () => {
  it('reads a finished one-off task as finished, not stopped', () => {
    const view = fixtureView(RUNNING_STATES);
    const migrate = view.services.find((service) => service.id === 'migrate')!;
    expect(migrate.finished).toBe(true);
    expect(displayState(migrate)).toBe('finished');
  });

  it('reads a service that has not begun, or waits for a dependency, as queued', () => {
    const view = fixtureView([{ id: 'db', state: 'running', restarts: 0 }, { id: 'api', state: 'starting', restarts: 0 }]);
    const byId = Object.fromEntries(view.services.map((service) => [service.id, service]));
    expect(displayState(byId.web!)).toBe('queued');
    // api waits for `migrate`, which has not finished.
    expect(byId.api!.waitingOn).toEqual(['migrate']);
    expect(displayState(byId.api!)).toBe('queued');
  });

  it('keeps the runtime lifecycle words for the rest', () => {
    expect(displayState({ state: 'running', finished: false, waitingOn: [] })).toBe('running');
    expect(displayState({ state: 'ready', finished: false, waitingOn: [] })).toBe('ready');
    expect(displayState({ state: 'starting', finished: false, waitingOn: [] })).toBe('starting');
    expect(displayState({ state: 'stopping', finished: false, waitingOn: [] })).toBe('stopping');
    expect(displayState({ state: 'failed', finished: false, waitingOn: [] })).toBe('failed');
  });

  it('gives every state a tone, failed being the only bad one', () => {
    expect(SERVICE_TONE.failed).toBe('bad');
    expect(Object.entries(SERVICE_TONE).filter(([, tone]) => tone === 'bad')).toHaveLength(1);
    expect(isUp('running') && isUp('ready') && !isUp('starting')).toBe(true);
  });
});

describe('grouping and actions', () => {
  it('groups tasks, then databases, then services, leaving out empty groups', () => {
    const view = fixtureView(RUNNING_STATES);
    expect(groupInOrder(SERVICE_GROUPS, view.services, groupOf).map((entry) => [entry.group, entry.items.map((s) => s.id)])).toEqual([
      ['task', ['migrate']], ['database', ['db']], ['service', ['api', 'web']],
    ]);
    expect(groupInOrder(SERVICE_GROUPS, view.services.filter((service) => service.id === 'web'), groupOf).map((entry) => entry.group)).toEqual(['service']);
    expect(groupOf({ oneShot: false, type: 'database' })).toBe('database');
  });

  it('offers restart and stop on a running service, start on a stopped one, run again on a finished task', () => {
    const view = fixtureView([...RUNNING_STATES.slice(0, 2), { id: 'api', state: 'failed', restarts: 3 }, { id: 'web', state: 'running', restarts: 0 }]);
    const byId = Object.fromEntries(view.services.map((service) => [service.id, service]));
    expect(serviceActions(byId.db!)).toEqual(['restart', 'stop']);
    expect(serviceActions(byId.migrate!)).toEqual(['rerun']);
    expect(serviceActions(byId.api!)).toEqual(['start']);
    expect(serviceActions({ state: 'stopping', finished: false, oneShot: false })).toEqual([]);
    expect(serviceActions({ state: 'starting', finished: false, oneShot: false })).toEqual(['stop']);
  });

  it('counts states in first-seen order', () => {
    expect(stateCounts(['running', 'failed', 'running', 'queued'])).toEqual([
      { state: 'running', count: 2 }, { state: 'failed', count: 1 }, { state: 'queued', count: 1 },
    ]);
  });
});
