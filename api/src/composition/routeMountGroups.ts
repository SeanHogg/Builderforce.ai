/**
 * The route-mount registry: the ordered list of route groups `buildApp` applies. Hono runs the
 * first-registered matching handler, so ORDER IS CONTRACT — public/static mounts precede the
 * dynamic routers that would shadow them, and `mountDomainRoutes` (the `/api/:domain/*` catch-all)
 * is always last. A new group goes where its auth model and path specificity require, not at the end.
 */
import type { RouteMountContext } from './appServices';
import { mountLlmAndMarketplaceRoutes } from './mountLlmAndMarketplaceRoutes';
import { mountKernelAndPublicRoutes } from './mountKernelAndPublicRoutes';
import { mountWebhookAndAuthRoutes } from './mountWebhookAndAuthRoutes';
import { mountWorkspaceAndInsightsRoutes } from './mountWorkspaceAndInsightsRoutes';
import { mountAdminSpecsAndCanvasRoutes } from './mountAdminSpecsAndCanvasRoutes';
import { mountFounderOperationsRoutes } from './mountFounderOperationsRoutes';
import { mountIntegrationsAndTelemetryRoutes } from './mountIntegrationsAndTelemetryRoutes';
import { mountProjectsAndIdeRoutes } from './mountProjectsAndIdeRoutes';
import { mountBoardsAndRepoRoutes } from './mountBoardsAndRepoRoutes';
import { mountReplayInsightsRoutes } from './mountReplayInsightsRoutes';
import { mountDomainRoutes } from './mountDomainRoutes';

export const ROUTE_MOUNT_GROUPS: ReadonlyArray<(context: RouteMountContext) => void> = [
  mountLlmAndMarketplaceRoutes,
  mountKernelAndPublicRoutes,
  mountWebhookAndAuthRoutes,
  mountWorkspaceAndInsightsRoutes,
  mountAdminSpecsAndCanvasRoutes,
  mountFounderOperationsRoutes,
  mountIntegrationsAndTelemetryRoutes,
  mountProjectsAndIdeRoutes,
  mountBoardsAndRepoRoutes,
  mountReplayInsightsRoutes,
  mountDomainRoutes,
];
