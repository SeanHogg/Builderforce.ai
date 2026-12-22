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
import {
  projectEnvironment,
  serviceStateOf,
  topologyLayout,
  type ApplicationRuntime,
  type ApplicationSpec,
  type EnvironmentSnapshot,
  type ServiceSnapshot,
} from '@seanhogg/builderforce-webcontainers/app';
import { PHONE_RUNTIMES } from './blueprintToApplicationSpec';
import type { RunLogLine, RunService, TargetRunSession } from './runTarget';
import { recordedFailure } from '@/lib/reportError';
import { SERVICE_STATE } from './serviceStateMap';
import { isInstallOnlyCommand } from '@/lib/browserRuntime/installCommand';

/** The marker a failed layout leaves, so it is not recomputed (and recorded) on every runtime event. */
const NO_LAYOUT = Symbol('no topology layout');

/**
 * `command` is the service's command from the application spec, when known: a package install there marks the service as
 * the run's install step, so the preview words its failure as an install failure (`installStep`).
 */
export function toRunService(snapshot: ServiceSnapshot, exposed = true, command?: string): RunService {
  const previewable = exposed && snapshot.type === 'application' && snapshot.port !== undefined;
  const failedPhase = snapshot.error && snapshot.error.phase !== 'stopped' ? snapshot.error.phase : undefined;
  return {
    id: snapshot.id,
    label: snapshot.id,
    state: SERVICE_STATE[snapshot.state],
    // A page a browser can show: an application listening on a port, never the
    // database (its port speaks Postgres) or a one-off step.
    previewable,
    ...(PHONE_RUNTIMES.has(snapshot.runtime) ? { formFactor: 'phone' as const } : {}),
    role: snapshot.role,
    ...(snapshot.preview ? { preview: true } : {}),
    ...(previewable && snapshot.url ? { url: snapshot.url } : {}),
    ...(snapshot.error ? { error: snapshot.error.message } : {}),
    ...(failedPhase ? { failedPhase } : {}),
    ...(command && isInstallOnlyCommand(command) ? { installStep: true as const } : {}),
  };
}

export interface BrowserRunHandle {
  session: TargetRunSession;
  /** Dispose the application because another owner took the runtime; services read `stopped`. */
  revoke(): Promise<void>;
  /** Tell the session's listeners something they read changed (its persistence, say). */
  notify(): void;
}

/** What `environment()` projects the runtime's services against: the application's spec and who it is. */
export interface BrowserEnvironmentIdentity {
  spec: ApplicationSpec;
  name?: string | null;
  environment?: string | null;
  tier?: EnvironmentSnapshot['tier'];
}

export function browserRunSession(
  app: ApplicationRuntime,
  onStop: () => void = () => undefined,
  previewServices?: ReadonlySet<string>,
  host?: Pick<PreviewRuntime, 'security'>,
  identity?: BrowserEnvironmentIdentity,
): BrowserRunHandle {
  const exposed = (id: string) => previewServices === undefined || previewServices.has(id);
  const listeners = new Set<() => void>();
  /** When the runtime last told us something changed: the projection's `freshness`. */
  let changedAt = Date.now();
  /** The spec never changes during a run, so its layout is worked out once — and so is the failure of an invalid graph. */
  let layout: ReturnType<typeof topologyLayout> | typeof NO_LAYOUT | undefined;
  const notify = () => {
    changedAt = Date.now();
    listeners.forEach((listener) => listener());
  };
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

  const session: TargetRunSession = {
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
      const command = identity?.spec.services.find((spec) => spec.id === snapshot.id)?.command;
      const service = toRunService(snapshot, exposed(snapshot.id), command);
      return disposal ? { id: service.id, label: service.label, previewable: service.previewable, formFactor: service.formFactor, state: 'stopped' } : service;
    }),
    url: (serviceId) => (disposal || !exposed(serviceId) ? undefined : app.getUrl(serviceId)),
    logs: (serviceId) => app.logs(serviceId).pipeThrough(new TransformStream({
      transform(entry, controller) {
        controller.enqueue({
          serviceId: entry.serviceId, text: entry.text, at: entry.at,
          ...(entry.source === 'runtime' ? { source: 'runtime' as const } : {}),
        } satisfies RunLogLine);
      },
    })),
    restart: (serviceId) => (disposal ? Promise.resolve() : app.restart(serviceId)),
    environment: () => (disposal || !identity ? undefined : projectEnvironment({
      id: app.applicationId,
      name: identity.name ?? null,
      environment: identity.environment ?? null,
      tier: identity.tier ?? null,
      spec: identity.spec,
      services: app.listServices().map(serviceStateOf),
      updatedAt: changedAt,
    }, { ordering: 'given' })),
    topology() {
      if (disposal || !identity) return undefined;
      if (layout === undefined) {
        try {
          layout = topologyLayout(identity.spec);
        } catch (error) {
          // An invalid graph has no layout (the Services list still shows everything): recorded once, remembered.
          recordedFailure('Laying out the service topology', undefined)(error);
          layout = NO_LAYOUT;
        }
      }
      return layout === NO_LAYOUT ? undefined : layout;
    },
    stopService: (serviceId) => (disposal ? Promise.resolve() : app.stopService(serviceId)),
    startService: (serviceId) => (disposal ? Promise.resolve() : app.startService(serviceId)),
    stop: () => dispose(true),
    stopped: () => disposal !== undefined,
    onState(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };

  return { session, revoke: () => dispose(false), notify };
}
