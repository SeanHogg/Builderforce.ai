/**
 * ManagedAgentHostContainerDO — the Cloudflare Container of a billed, managed AgentHost.
 *
 * It is its own class (and its own `[[containers]]` block) because a container's
 * `instance_type` is set per class: a managed host is a small always-available worker
 * that does not build or test, so it runs on `basic` (1 GiB) with idle sleep, where the
 * run sandbox ({@link AgentContainerDO}) needs `standard-1`. The image is the same
 * (`api/container`); only the sizing and the lifetime differ.
 *
 * Bound in wrangler.toml as `MANAGED_AGENT_HOST_CONTAINER`. One instance per hosting
 * request (`idFromName('managed-host:<requestId>')`, see
 * `application/tenant/managedAgentHostRuntime.ts`).
 *
 * Port, internet access, the error hook and the minute recorder are
 * {@link ManagedContainerDO}'s. The one control route handled here is the stop that
 * deprovisioning sends ({@link PREVIEW_CONTROL_STOP_PATH}): it is answered by this DO and
 * never forwarded, because a request forwarded into the container would keep it alive.
 */
import { PREVIEW_CONTROL_STOP_PATH } from '../../application/runtime/previewSessions';
import { ManagedContainerDO } from './ManagedContainerDO';

/** Idle window before a managed host's container sleeps (the next request wakes it). */
export const MANAGED_HOST_SLEEP_AFTER = '10m';

export class ManagedAgentHostContainerDO extends ManagedContainerDO {
  protected readonly containerKind = 'managed-host';

  sleepAfter = MANAGED_HOST_SLEEP_AFTER;

  override async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST' && new URL(request.url).pathname === PREVIEW_CONTROL_STOP_PATH) {
      await this.stop();
      return new Response(null, { status: 204 });
    }
    return super.fetch(request);
  }
}
