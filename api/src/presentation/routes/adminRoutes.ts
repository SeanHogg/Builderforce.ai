/**
 * Superadmin routes — /api/admin/*
 *
 * All routes require a WebJWT with sa: true (enforced by superAdminMiddleware).
 * This file only composes the area routers; each owns its paths:
 *
 *   adminRoutesBilling / adminRoutesBillingDiscounts — pricing, managed hosts, discount codes, tenant overrides
 *   adminRoutesLegal          — legal documents and privacy requests
 *   adminRoutesNewsletter     — newsletter subscribers, templates, events
 *   adminRoutesSecurity       — member MFA / sessions, plus the users + tenants directories
 *   adminRoutesUsers          — user management and effective permissions
 *   adminRoutesMarketing      — visitors, leads, broadcasts, suspect accounts, feedback
 *   adminRoutesPlatformHealth — health, errors, email failures
 *   adminRoutesImpersonation  — impersonation sessions (and the deprecated /impersonate alias)
 *   adminRoutesLlm            — LLM usage, traces, vendor health, ratings
 *   adminRoutesPlatformCatalog — platform personas and project governance
 *   adminRoutesAccess / adminRoutesAccessModules — audit log, permissions, modules, tenant API keys
 *   adminRoutesPublishers     — publisher state, suspension, partner track
 *   adminRoutesProofConsoles  — the Wizard-of-Oz operator queue and the pilot report
 *   adminRoutesFeatureDemand  — who asked for a platform feature that is not built yet (custom domains)
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { superAdminMiddleware } from '../middleware/superAdminMiddleware';
import { createAdminAccessRoutes } from './adminRoutesAccess';
import { createAdminAccessModulesRoutes } from './adminRoutesAccessModules';
import { createAdminBillingRoutes } from './adminRoutesBilling';
import { createAdminDiscountCodeRoutes } from './adminRoutesBillingDiscounts';
import { createAdminFeatureDemandRoutes } from './adminRoutesFeatureDemand';
import { createAdminImpersonationRoutes } from './adminRoutesImpersonation';
import { createAdminLegalRoutes } from './adminRoutesLegal';
import { createAdminLlmRoutes } from './adminRoutesLlm';
import { createAdminMarketingRoutes } from './adminRoutesMarketing';
import { createAdminNewsletterRoutes } from './adminRoutesNewsletter';
import { createAdminPlatformCatalogRoutes } from './adminRoutesPlatformCatalog';
import { createAdminPlatformHealthRoutes } from './adminRoutesPlatformHealth';
import { createAdminProofConsoleRoutes } from './adminRoutesProofConsoles';
import { createAdminPublisherRoutes } from './adminRoutesPublishers';
import { createAdminSecurityRoutes } from './adminRoutesSecurity';
import { createAdminUsersRoutes } from './adminRoutesUsers';

export function createAdminRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // All admin routes require superadmin WebJWT
  router.use('*', superAdminMiddleware);

  router.route('/', createAdminBillingRoutes());
  router.route('/', createAdminLegalRoutes());
  router.route('/', createAdminNewsletterRoutes());
  router.route('/', createAdminSecurityRoutes());
  router.route('/', createAdminMarketingRoutes());
  router.route('/', createAdminDiscountCodeRoutes());
  router.route('/', createAdminUsersRoutes());
  router.route('/', createAdminPlatformHealthRoutes());
  router.route('/', createAdminImpersonationRoutes());
  router.route('/', createAdminLlmRoutes());
  router.route('/', createAdminPlatformCatalogRoutes());
  router.route('/', createAdminAccessRoutes());
  router.route('/', createAdminAccessModulesRoutes());
  router.route('/', createAdminPublisherRoutes());
  router.route('/', createAdminProofConsoleRoutes());
  router.route('/', createAdminFeatureDemandRoutes());

  return router;
}
