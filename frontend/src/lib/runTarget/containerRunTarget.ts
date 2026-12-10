/**
 * The `container` RunTarget (PRD 31 §W1) — the app runs in the project's cloud-run
 * container and is reached through the signed preview ingress. This wraps the ONE
 * existing path (`loadLivePreview` → `GET /runtime/{executions|projects}/:id/preview-url`)
 * behind the port with no change in behaviour:
 * - the container's own run owns its lifecycle, so `stop()` only lets go of the link, and a service's
 *   "stop" is a DETACH (`stopKind: 'detach'`) the UI labels as such;
 * - `restart()` mints a new ticket (what Restart has always done);
 * - no container is live → it declines (`noContainerPreview`), never a fake preview;
 * - a plan-limit 402 still rejects, so the surface renders its upgrade gate (D7: the
 *   container tier keeps its `livePreview` entitlement).
 * The container exposes no log channel to the browser yet, so `logs()` is empty.
 */
import { loadLivePreview, type LivePreviewLink } from '@/lib/siteApi';
import { recordedFailure } from '@/lib/reportError';
import { containerEnvironment, containerTopology } from './containerEnvironment';
import { closedLogStream, type RunContext, type RunService, type RunStart, type RunTarget, type TargetRunSession } from './runTarget';

/** A container preview's services: the link's named ones, or its one app. */
export function containerServices(link: LivePreviewLink | null): RunService[] {
  if (!link) return [];
  const state = link.status === 'starting' ? 'starting' : 'live';
  if (link.services && link.services.length > 0) {
    return link.services.map((service) => ({ id: service.id, label: service.label, url: service.url, state, previewable: true }));
  }
  return [{ id: 'app', url: link.url, state, previewable: true }];
}

function containerSession(first: LivePreviewLink, context: RunContext): TargetRunSession {
  let link: LivePreviewLink | null = first;
  /** When the link last changed: the environment projection's `freshness`. */
  let changedAt = Date.now();
  /**
   * Services the viewer let go of. The container API has no per-service stop or start (the cloud run owns the
   * container's lifecycle, and `stop()` below only lets go of the link), so stopping a service DETACHES it from this
   * preview and starting it re-attaches by minting a new ticket — the same thing Restart does.
   */
  const detached = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => {
    changedAt = Date.now();
    listeners.forEach((listener) => listener());
  };
  const services = () => containerServices(link).map((service) => (detached.has(service.id)
    ? { id: service.id, label: service.label, state: 'stopped' as const, previewable: service.previewable }
    : service));
  /** Mints a new ticket, and only once that SUCCEEDS lets the service back in: a failed reattach leaves it detached. */
  const reattach = async (serviceId: string) => {
    link = await loadLivePreview({ projectId: context.projectId, executionId: context.executionId });
    detached.delete(serviceId);
    notify();
  };
  return {
    targetId: 'container',
    // Stopping a service here only lets go of it: the container keeps running (see `detached`).
    stopKind: 'detach',
    hasLogs: false,
    services,
    url: (serviceId) => services().find((service) => service.id === serviceId)?.url,
    logs: () => closedLogStream(),
    async restart(serviceId) {
      await reattach(serviceId);
    },
    environment: () => containerEnvironment(link, services(), { projectId: context.projectId, updatedAt: changedAt }),
    topology: () => {
      try {
        return containerTopology(services(), context.projectId);
      } catch (error) {
        recordedFailure('Laying out the container service topology', undefined)(error);
        return undefined;
      }
    },
    async stopService(serviceId) {
      detached.add(serviceId);
      notify();
    },
    async startService(serviceId) {
      await reattach(serviceId);
    },
    async stop() {
      listeners.clear();
    },
    onState(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const containerRunTarget: RunTarget = {
  id: 'container',
  // The container run is already going (W1 starts it); opening the preview only attaches.
  startsOn: 'attach',
  // Anything the browser declines runs here: wrangler/Miniflare, Docker, native addons.
  accepts: () => ({ ok: true }),
  async start(_blueprint, context): Promise<RunStart> {
    const link = await loadLivePreview({ projectId: context.projectId, executionId: context.executionId });
    if (!link) return { ok: false, code: 'noContainerPreview' };
    return { ok: true, session: containerSession(link, context) };
  },
};
