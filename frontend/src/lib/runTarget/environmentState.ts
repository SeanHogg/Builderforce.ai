/**
 * ONE state model for the preview panel. A session that has an environment (`RunSession.environment()`)
 * is the authority on each service's state and last error: the panel reads those from the
 * `EnvironmentView`, never from `session.services()`. `session.services()` stays the source only of
 * preview-only metadata (previewable, formFactor, label, the url a tab frames) — what the view does not carry.
 */
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import { displayState, type ServiceDisplayState } from '@/lib/environments/serviceDisplay';
import type { RunService, RunServiceState } from './runTarget';

const RUN_STATE: Readonly<Record<ServiceDisplayState, RunServiceState>> = {
  running: 'live',
  ready: 'live',
  finished: 'live',
  stopped: 'stopped',
  stopping: 'stopped',
  failed: 'failed',
  queued: 'starting',
  starting: 'starting',
};

/**
 * `services` with each one's `state` and `error` taken from the environment view. A service the view
 * does not list keeps its own; with no view (a session without an environment) the list is returned as is.
 */
export function overlayEnvironmentState(services: readonly RunService[], view: EnvironmentView | undefined): RunService[] {
  if (!view) return [...services];
  const byId = new Map(view.services.map((service) => [service.id, service]));
  return services.map((service) => {
    const viewed = byId.get(service.id);
    if (!viewed) return service;
    const { error: _stale, ...rest } = service;
    return {
      ...rest,
      state: RUN_STATE[displayState(viewed)],
      ...(viewed.lastError ? { error: viewed.lastError.message } : {}),
    };
  });
}

/** Whether every service is stopped: the view's when there is one, the session's own list otherwise. */
export function allServicesStopped(services: readonly RunService[], view: EnvironmentView | undefined): boolean {
  if (view) return view.services.length > 0 && view.services.every((service) => displayState(service) === 'stopped');
  return services.length > 0 && services.every((service) => service.state === 'stopped');
}
