import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
/**
 * A browser `ApplicationRuntime` seen as a `RunSession` — the adapter half that
 * translates the runtime's lifecycle (discovered → … → running, failed) into the
 * preview surface's four states, and its log entries into `RunLogLine`s.
 *
 * The session can be REVOKED: when another owner takes the page's one runtime (the
 * editor's workspace), the application is disposed and every service reads `stopped`
 * — the surface says so instead of showing a preview that no longer exists.
 */
import type { ApplicationRuntime, ServiceSnapshot, ServiceState } from '@seanhogg/builderforce-webcontainers/app';
import { PHONE_RUNTIMES } from './blueprintToApplicationSpec';
import type { RunLogLine, RunService, RunServiceState, RunSession } from './runTarget';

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

export function toRunService(snapshot: ServiceSnapshot, exposed = true): RunService {
  const previewable = exposed && snapshot.type === 'application' && snapshot.port !== undefined;
  return {
    id: snapshot.id,
    label: snapshot.id,
    state: SERVICE_STATE[snapshot.state],
    // A page a browser can show: an application listening on a port, never the
    // database (its port speaks Postgres) or a one-off step.
    previewable,
    ...(PHONE_RUNTIMES.has(snapshot.runtime) ? { formFactor: 'phone' as const } : {}),
    ...(previewable && snapshot.url ? { url: snapshot.url } : {}),
    ...(snapshot.error ? { error: snapshot.error.message } : {}),
  };
}

export interface BrowserRunHandle {
  session: RunSession;
  /** Dispose the application because another owner took the runtime; services read `stopped`. */
  revoke(): Promise<void>;
  /** Tell the session's listeners something they read changed (its persistence, say). */
  notify(): void;
}

export function browserRunSession(
  app: ApplicationRuntime,
  onStop: () => void = () => undefined,
  previewServices?: ReadonlySet<string>,
  host?: Pick<PreviewRuntime, 'security'>,
): BrowserRunHandle {
  const exposed = (id: string) => previewServices === undefined || previewServices.has(id);
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  let disposal: Promise<void> | undefined;
  const offState = app.onStateChange(notify);
  const offError = app.onError(notify);
  function dispose(stopping: boolean): Promise<void> {
    if (disposal) return disposal;
    offState();
    offError();
    disposal = Promise.resolve().then(() => app.dispose()).finally(() => {
      if (stopping) onStop();
      notify();
      listeners.clear();
    });
    return disposal;
  }

  const session: RunSession = {
    targetId: 'browser',
    diagnostics() {
      if (disposal || !host) return undefined;
      const running = app.listServices().filter((service) => service.state === 'running' || service.state === 'ready');
      const events = host.security().events({ applicationId: app.applicationId });
      return {
        activeServices: running.length,
        runningDatabases: running.filter((service) => service.type === 'database').length,
        runningTrainingJobs: running.filter((service) => service.type === 'training').length,
        securityEvents: events.map(({ occurredAt, context, ruleId, reasonCode, action }) => ({
          occurredAt, serviceId: context.serviceId, ruleId, reasonCode, action,
        })),
      };
    },
    services: () => app.listServices().map((snapshot) => {
      const service = toRunService(snapshot, exposed(snapshot.id));
      return disposal ? { id: service.id, label: service.label, previewable: service.previewable, formFactor: service.formFactor, state: 'stopped' } : service;
    }),
    url: (serviceId) => (disposal || !exposed(serviceId) ? undefined : app.getUrl(serviceId)),
    logs: (serviceId) => app.logs(serviceId).pipeThrough(new TransformStream({
      transform(entry, controller) {
        controller.enqueue({ serviceId: entry.serviceId, text: entry.text, at: entry.at } satisfies RunLogLine);
      },
    })),
    restart: (serviceId) => (disposal ? Promise.resolve() : app.restart(serviceId)),
    stop: () => dispose(true),
    stopped: () => disposal !== undefined,
    onState(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };

  return { session, revoke: () => dispose(false), notify };
}
