import { useCallback, useEffect, useRef, useState } from 'react';
import { isStoppedByUser } from '@seanhogg/builderforce-webcontainers/app';
import type { EnvironmentView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { recordedFailure } from '@/lib/reportError';
import { ENVIRONMENT_BUSY, failureMessage, runEnvironmentCommand, type EnvironmentCommand } from '@/lib/environments/environmentCommands';
import type { ServiceAction } from '@/lib/environments/serviceDisplay';


export interface ServiceControls {
  /** Service ids with a command in flight, or {@link ENVIRONMENT_BUSY}. */
  busy: ReadonlySet<string>;
  /** The last command's failure, until the next command starts. */
  error: string | null;
  serviceCommand(action: ServiceAction, serviceId: string): Promise<void>;
  environmentCommand(command: EnvironmentCommand): Promise<void>;
}

/**
 * Start / stop / restart for a service and for the whole environment, over the session's runtime.
 * The state shown changes through the runtime's events, not through this hook: it only keeps what is in flight and
 * what failed. A start that the user's own Stop cut short (`isStoppedByUser`) is not a failure and shows nothing.
 */
export function useServiceControls(session: RunSession | null, view: EnvironmentView | undefined): ServiceControls {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  // Set on every mount, not only the first: React's strict mode runs the cleanup and then the effect again.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const track = useCallback(async (key: string, work: () => Promise<void>) => {
    setError(null);
    setBusy((current) => new Set(current).add(key));
    try {
      await work();
    } catch (caught) {
      if (isStoppedByUser(caught)) return;
      recordedFailure('Controlling an environment service', undefined)(caught);
      if (alive.current) setError(failureMessage(caught));
    } finally {
      if (alive.current) setBusy((current) => { const next = new Set(current); next.delete(key); return next; });
    }
  }, []);

  const serviceCommand = useCallback((action: ServiceAction, serviceId: string) => track(serviceId, async () => {
    if (!session) return;
    if (action === 'restart') await session.restart(serviceId);
    else if (action === 'stop') await session.stopService?.(serviceId);
    else await session.startService?.(serviceId);
  }), [session, track]);

  const environmentCommand = useCallback((command: EnvironmentCommand) => track(ENVIRONMENT_BUSY, async () => {
    if (!session || !view) return;
    await runEnvironmentCommand(session, view, command);
  }), [session, view, track]);

  return { busy, error, serviceCommand, environmentCommand };
}
