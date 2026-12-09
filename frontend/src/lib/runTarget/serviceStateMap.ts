/**
 * The ONE mapping between the runtime's service lifecycle and the preview surface's four run states.
 * Types only from the runtime package, so the lists that read it (Environments) do not load the runtime.
 */
import type { ServiceState } from '@seanhogg/builderforce-webcontainers/app';
import type { RunServiceState } from './runTarget';

/** The runtime's lifecycle, as the preview surface states it. */
export const SERVICE_STATE: Readonly<Record<ServiceState, RunServiceState>> = {
  discovered: 'starting',
  preparing: 'starting',
  starting: 'starting',
  ready: 'live',
  running: 'live',
  stopping: 'stopped',
  stopped: 'stopped',
  failed: 'failed',
};

/**
 * The lifecycle state a run state stands for, read back out of {@link SERVICE_STATE} (the latest entry that maps
 * to it: `live` is `running`, `starting` is `starting`, `stopped` is `stopped`) — for a session that only reports
 * run states (a container preview), so it reads through the same display rules as a projected one.
 */
export function serviceStateOfRun(state: RunServiceState): ServiceState {
  const entry = (Object.entries(SERVICE_STATE) as Array<[ServiceState, RunServiceState]>).reverse().find(([, run]) => run === state);
  return entry ? entry[0] : 'failed';
}
