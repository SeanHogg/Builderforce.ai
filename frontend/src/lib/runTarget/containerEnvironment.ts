/**
 * A container preview as an ENVIRONMENT (`projectEnvironment`): the same projection a browser run has, built from
 * what the container run reports — each service's label, URL and whether it is still booting. The container API
 * gives no per-service port, restart count or error, so those read as absent / zero.
 * Pure: the session owns the link and which services were detached.
 */
import { projectEnvironment, topologyLayout, type EnvironmentView, type TopologyLayout } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers-core/app';
import type { LivePreviewLink } from '@/lib/siteApi';
import type { RunService } from './runTarget';

/** The spec of a container preview: its services, each a long-running application with no dependencies. */
export function containerSpec(services: readonly Pick<RunService, 'id'>[], projectId: string): ApplicationSpec {
  return {
    projectId,
    services: services.map((service) => ({
      id: service.id,
      type: 'application' as const,
      runtime: 'container',
      // The container runs the program itself; the spec only needs the non-empty `command` a valid application carries
      // (without it `topologyLayout` rejects the spec as `missing-command`).
      command: 'container',
      // No port is known, so the default readiness would make it a one-off task: it is a service that stays up.
      readiness: { kind: 'started' as const },
    })),
  };
}

/**
 * The environment of a container preview, `undefined` when no link is held. `detached` ids read `stopped`
 * (the viewer let go of them; the container run keeps its own lifecycle).
 */
export function containerEnvironment(
  link: LivePreviewLink | null,
  services: readonly RunService[],
  options: { projectId: string; updatedAt: number },
): EnvironmentView | undefined {
  if (!link) return undefined;
  return projectEnvironment({
    id: `container:${options.projectId}`,
    name: null,
    environment: null,
    tier: null,
    spec: containerSpec(services, options.projectId),
    services: services.map((service) => ({
      id: service.id,
      state: service.state === 'live' ? 'running' : service.state === 'starting' ? 'starting' : service.state === 'failed' ? 'failed' : 'stopped',
      restarts: 0,
      ...(service.url ? { url: service.url } : {}),
    })),
    updatedAt: options.updatedAt,
  }, { ordering: 'given' });
}

/** The single-layer layout of a container preview's services (no dependencies between them). */
export function containerTopology(services: readonly RunService[], projectId: string): TopologyLayout | undefined {
  if (services.length === 0) return undefined;
  return topologyLayout(containerSpec(services, projectId));
}
