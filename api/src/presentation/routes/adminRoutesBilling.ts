import { Hono } from 'hono';
import type { Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { getPricingDraft, publishPricing, savePricingDraft } from '../../application/tenant/pricingConfiguration';
import { provisionManagedAgentHostRequest, type ManagedAgentHostRequestStatus } from '../../application/tenant/managedAgentHostSubscription';
import { listManagedAgentHostQueue } from '../../application/admin/managedAgentHostQueue';
import { setTenantPremiumOverride, setTenantTokenLimitOverride } from '../../application/admin/adminBillingOverrides';
import { positiveIntParam } from '../../domain/shared/boundedInt';
import { adminActorId, auditAdmin, auditAdminNoIp } from './adminRouteAudit';
import { nonZeroIdParam } from './adminRouteIdParam';
import { parseBody } from './requestBody';
import {
  ManagedAgentHostProvisionBody,
  PremiumOverrideBody,
  PricingDraftBody,
  TokenLimitOverrideBody,
} from './adminRoutes.schemas';

/**
 * After a tenant override has been written (and its plan cache dropped): leave
 * the forensic trail (who flipped it, from what to what). An audit failure is
 * reported, never allowed to fail the change that already happened.
 */
async function auditTenantOverrideChange(
  c: Context<HonoEnv>,
  tenantId: number,
  event: string,
  from: unknown,
  to: unknown,
): Promise<void> {
  await auditAdmin(c, event, { tenantId, metadata: { from: from ?? null, to } }).catch((error) => {
    reportCaughtError(error, { source: 'presentation/routes/adminRoutesBilling.ts', operation: 'recordTenantOverrideChange' });
  });
}

/** Platform pricing, managed-agent-host provisioning and per-tenant plan overrides. */
export function createAdminBillingRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/pricing', async (c) => c.json(await getPricingDraft(requestDb(c))));

  router.get('/managed-agent-hosts', async (c) => {
    return c.json({ requests: await listManagedAgentHostQueue(requestDb(c), c.req.query('status')) });
  });

  router.patch('/managed-agent-hosts/:id', async (c) => {
    const db = requestDb(c);
    const id = positiveIntParam(c.req.param('id'));
    if (id === undefined) return c.json({ error: 'Invalid request id' }, 400);
    const body = await parseBody(c, ManagedAgentHostProvisionBody);
    if (!body.status) return c.json({ error: 'status is required' }, 400);
    const result = await provisionManagedAgentHostRequest(db, {
      requestId: id,
      status: body.status as ManagedAgentHostRequestStatus,
      agentHostId: body.agentHostId ?? null,
    });
    if ('error' in result) return c.json({ error: result.error.error }, result.error.status);
    await auditAdminNoIp(c, 'MANAGED_AGENT_HOST_PROVISIONED', {
      metadata: { requestId: id, status: body.status, agentHostId: body.agentHostId ?? null },
    });
    return c.json({ request: result.request });
  });

  // Draft saves never touch the public cache. Only the explicit publication
  // boundary below can make content visible and invalidate cached responses.
  router.put('/pricing/draft', async (c) => {
    // Read above the try: an unreadable body is the shared 400, not this catch's message.
    const document = await parseBody(c, PricingDraftBody);
    try {
      return c.json({ draft: await savePricingDraft(requestDb(c), document) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Invalid pricing configuration' }, 400);
    }
  });

  router.post('/pricing/publish', async (c) => {
    const published = await publishPricing(requestDb(c), c.env, adminActorId(c));
    await auditAdminNoIp(c, 'PLATFORM_PRICING_PUBLISHED', {
      metadata: { currency: published.currency, publishedAt: published.publishedAt },
    });
    return c.json({ published });
  });

  // PATCH /tenants/:id/token-limit-override — Body: { tenantUsageOverride: number | null }
  //   null → clear override (revert to plan default)
  //   -1   → unlimited (skip the gate entirely)
  //   >= 0 → use this value as the daily token cap
  router.patch('/tenants/:id/token-limit-override', async (c) => {
    const tenantId = nonZeroIdParam(c.req.param('id'));
    if (tenantId === null) return c.json({ error: 'Invalid tenant id' }, 400);

    const body = await parseBody(c, TokenLimitOverrideBody);
    const value = body.tenantUsageOverride;
    if (value !== null && value !== undefined) {
      if (!Number.isInteger(value) || value < -1) {
        return c.json({
          error: 'tenantUsageOverride must be null, -1 (unlimited), or a non-negative integer',
        }, 400);
      }
    }
    const next = value === undefined ? null : value;

    const change = await setTenantTokenLimitOverride(requestDb(c), c.env, tenantId, next);
    if (!change) return c.json({ error: 'Tenant not found' }, 404);
    await auditTenantOverrideChange(c, tenantId, 'TOKEN_LIMIT_OVERRIDE_CHANGED', change.previous, change.current);

    return c.json({ id: change.id, tenantUsageOverride: change.current });
  });

  // PATCH /tenants/:id/premium-override — Body: { premiumOverride: boolean }
  //   true  → premium routing (top PREMIUM-tier models + extended vendor timeout)
  //   false → revert to plan-driven routing
  router.patch('/tenants/:id/premium-override', async (c) => {
    const tenantId = nonZeroIdParam(c.req.param('id'));
    if (tenantId === null) return c.json({ error: 'Invalid tenant id' }, 400);

    const body = await parseBody(c, PremiumOverrideBody);
    if (typeof body.premiumOverride !== 'boolean') {
      return c.json({ error: 'premiumOverride must be a boolean' }, 400);
    }

    const change = await setTenantPremiumOverride(requestDb(c), c.env, tenantId, body.premiumOverride);
    if (!change) return c.json({ error: 'Tenant not found' }, 404);
    await auditTenantOverrideChange(c, tenantId, 'PREMIUM_OVERRIDE_CHANGED', change.previous, change.current);

    return c.json({ id: change.id, premiumOverride: change.current });
  });

  return router;
}
