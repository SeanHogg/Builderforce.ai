/**
 * How a service of an `EnvironmentView` is shown: the one state word the UI uses, the colour tone it carries,
 * the group it sits in and the actions it offers. Pure, so the Services list, the topology graph and the tests
 * read the same rules.
 */
import type { ServiceView } from '@seanhogg/builderforce-webcontainers-core/app/view';

export type ServiceDisplayState =
  | 'running' | 'ready' | 'finished' | 'stopped' | 'failed' | 'queued' | 'starting' | 'stopping';

/** A theme token family: `ok` live, `bad` failed, `warn` waiting, `run` in motion, `off` at rest. */
export type ServiceTone = 'ok' | 'bad' | 'warn' | 'run' | 'off';

export const SERVICE_TONE: Readonly<Record<ServiceDisplayState, ServiceTone>> = {
  running: 'ok',
  ready: 'ok',
  finished: 'off',
  stopped: 'off',
  failed: 'bad',
  queued: 'warn',
  starting: 'run',
  stopping: 'run',
};

/**
 * The state a person reads. The runtime's lifecycle has no "queued" or "finished": a service that has not begun
 * (or that waits for a dependency that is not ready) is queued, and a one-off task that exited 0 is finished.
 */
export function displayState(service: Pick<ServiceView, 'state' | 'finished' | 'waitingOn'>): ServiceDisplayState {
  if (service.finished) return 'finished';
  switch (service.state) {
    case 'discovered': return 'queued';
    case 'preparing':
    case 'starting': return service.waitingOn.length > 0 ? 'queued' : 'starting';
    case 'ready': return 'ready';
    case 'running': return 'running';
    case 'stopping': return 'stopping';
    case 'stopped': return 'stopped';
    case 'failed': return 'failed';
  }
}

export type ServiceGroup = 'task' | 'database' | 'service';

export const SERVICE_GROUPS: readonly ServiceGroup[] = ['task', 'database', 'service'];

export function groupOf(service: Pick<ServiceView, 'oneShot' | 'type'>): ServiceGroup {
  if (service.oneShot) return 'task';
  return service.type === 'database' ? 'database' : 'service';
}

/** The services by group, tasks then databases then services, empty groups left out. Order inside a group is kept. */
export function groupServices(services: readonly ServiceView[]): Array<{ group: ServiceGroup; services: ServiceView[] }> {
  return SERVICE_GROUPS
    .map((group) => ({ group, services: services.filter((service) => groupOf(service) === group) }))
    .filter((entry) => entry.services.length > 0);
}

/** `rerun` runs a finished one-off task again; it is `start` for a task. */
export type ServiceAction = 'restart' | 'stop' | 'start' | 'rerun';

/** The actions a service offers right now. A finished task can only run again; a service that is up can restart or stop. */
export function serviceActions(service: Pick<ServiceView, 'state' | 'finished' | 'oneShot'>): ServiceAction[] {
  if (service.finished) return ['rerun'];
  switch (service.state) {
    case 'running':
    case 'ready': return ['restart', 'stop'];
    case 'preparing':
    case 'starting': return ['stop'];
    case 'stopping': return [];
    case 'discovered':
    case 'stopped':
    case 'failed': return [service.oneShot ? 'rerun' : 'start'];
  }
}

/**
 * The catalog key (under `environments.action`) of an action's label. A session whose stop is a DETACH
 * (`RunSession.stopKind`) says Detach / Reattach, so the UI never claims a container it merely let go of stopped.
 */
export function actionLabelKey(action: ServiceAction, stopKind: 'stop' | 'detach' | undefined): ServiceAction | 'detach' | 'reattach' {
  if (stopKind !== 'detach') return action;
  if (action === 'stop') return 'detach';
  if (action === 'start') return 'reattach';
  return action;
}

export const isUp =(state: ServiceDisplayState): boolean => state === 'running' || state === 'ready';

/** Up or on its way (starting, stopping): what makes an environment "running" rather than stopped. */
export const isActive = (state: ServiceDisplayState): boolean => isUp(state) || state === 'starting' || state === 'stopping';

/** Whether any of these services is up or on its way: what decides Running vs Stopped, and Stop vs Start. */
export const anyActive = (states: readonly ServiceDisplayState[]): boolean => states.some(isActive);

/** How many of these services have failed. */
export const failedCount = (states: readonly ServiceDisplayState[]): number => states.filter((state) => state === 'failed').length;

/** `{ state, count }` per distinct state, in first-seen order — the chips of an environment row. */
export function stateCounts(states: readonly ServiceDisplayState[]): Array<{ state: ServiceDisplayState; count: number }> {
  const counts = new Map<ServiceDisplayState, number>();
  for (const state of states) counts.set(state, (counts.get(state) ?? 0) + 1);
  return [...counts].map(([state, count]) => ({ state, count }));
}
