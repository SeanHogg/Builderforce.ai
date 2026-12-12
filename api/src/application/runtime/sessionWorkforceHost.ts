/**
 * The composition of the container workforce port (`containerWorkforce.ts`) over the session container
 * (`infrastructure/relay/sessionContainerWorkforceHost.ts`). Loaded lazily: the adapter's graph (schema, the Durable
 * Object namespace) stays out of the run loop's startup, the same way the other Durable Object adapters are.
 *
 * Without the `SESSION_CONTAINER` binding (local dev, a non-Containers deploy) there is no host, so a workforce tool
 * answers `workforceNotAttached()` exactly as before.
 */
import type { ContainerWorkforceHost } from './containerWorkforce';
import type { RuntimeToolCaller } from './runtimePreviewTools';

export function sessionWorkforceHost(caller: Pick<RuntimeToolCaller, 'env' | 'db' | 'tenantId'>): ContainerWorkforceHost | undefined {
  if (!caller.env.SESSION_CONTAINER) return undefined;
  return {
    async call(projectId, tool, args) {
      const { sessionContainerWorkforceHost } = await import('../../infrastructure/relay/sessionContainerWorkforceHost');
      return sessionContainerWorkforceHost(caller.env, caller.db, caller.tenantId).call(projectId, tool, args);
    },
  };
}
