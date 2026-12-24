/**
 * A manifest run's progress, service by service: each service's lifecycle change becomes a {@link RunStageEvent}
 * (a package install starting is `installing`, any other service starting is `starting`, `ready` once it is up,
 * `failed` when it fails) and every line its processes print is reported as it arrives — so the terminal shows the
 * install and the dev server working, instead of nothing until the run ends.
 *
 * Reads the application runtime's own channels (`onStateChange`, `logs()`), never a second copy of its state.
 */
import type { ApplicationRuntime } from '@seanhogg/builderforce-webcontainers/app';
import { isInstallOnlyCommand } from '@/lib/browserRuntime/installCommand';
import { recordedFailure } from '@/lib/reportError';
import type { RunProgress } from './runProgress';
import type { RunSession } from './runTarget';

export interface ServiceStageSources {
  /** The service's command from the application spec, when it has one. */
  commandOf(serviceId: string): string | undefined;
  /** Where a browser reaches the service, when it is shown (the session's `url`). */
  urlOf(serviceId: string): string | undefined;
  /**
   * A child environment's path (`api`, `api/worker`): its services are reported as `<scope>/<id>` — the ids the parent
   * session lists them under (`childEnvironmentGroup.attach`), so the terminal names which environment printed a line.
   */
  scope?: string;
}

/**
 * {@link watchServiceStages} for the run session that wraps `app`: the watch ends when the session stops or is revoked
 * (its last `onState` reports `stopped()`), even if the application's log stream never closes — and on the returned stop.
 */
export function watchSessionStages(
  session: Pick<RunSession, 'onState' | 'stopped'>,
  app: Pick<ApplicationRuntime, 'onStateChange' | 'logs'>,
  progress: RunProgress,
  sources: ServiceStageSources,
): () => void {
  const stopWatching = watchServiceStages(app, progress, sources);
  let offSession: (() => void) | undefined;
  const stop = () => {
    offSession?.();
    offSession = undefined;
    stopWatching();
  };
  offSession = session.onState(() => { if (session.stopped?.()) stop(); });
  return stop;
}

/**
 * Report `app`'s service stages and output to `progress` until the application is disposed (its log stream closes)
 * or the returned stop is called.
 */
export function watchServiceStages(
  app: Pick<ApplicationRuntime, 'onStateChange' | 'logs'>,
  progress: RunProgress,
  sources: ServiceStageSources,
): () => void {
  const shown = (id: string) => (sources.scope ? `${sources.scope}/${id}` : id);
  const offState = app.onStateChange(({ serviceId: id, to }) => {
    const serviceId = shown(id);
    if (to === 'starting') {
      const command = sources.commandOf(id);
      const stage = command && isInstallOnlyCommand(command) ? 'installing' : 'starting';
      progress.stage({ stage, serviceId, ...(command ? { command } : {}) });
    } else if (to === 'ready') {
      const url = sources.urlOf(id);
      progress.stage({ stage: 'ready', serviceId, ...(url ? { url } : {}) });
    } else if (to === 'failed') {
      const command = sources.commandOf(id);
      progress.stage({ stage: 'failed', step: command && isInstallOnlyCommand(command) ? 'installing' : 'starting', serviceId });
    }
  });
  const reader = app.logs().getReader();
  let reading = true;
  const stop = () => {
    if (!reading) return;
    reading = false;
    offState();
    void reader.cancel().catch(recordedFailure('Closing the run output stream', undefined));
  };
  void (async () => {
    while (reading) {
      const { done, value } = await reader.read();
      if (done) break;
      progress.output({ serviceId: shown(value.serviceId), text: value.text, at: value.at, ...(value.source === 'runtime' ? { source: 'runtime' as const } : {}) });
    }
  })()
    .catch(recordedFailure('Reading the run output for the terminal', undefined))
    .finally(() => {
      // The stream closed (the application was disposed): nothing more will change.
      if (reading) {
        reading = false;
        offState();
      }
    });
  return stop;
}
