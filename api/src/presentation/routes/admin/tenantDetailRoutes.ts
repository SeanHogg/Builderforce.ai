/**
 * /api/admin/tenants/:tenantId/* — the superadmin WORKSPACE DETAIL drawer's API.
 *
 *   GET  /overview                 plan, billing, Stripe ids, wallets, storage, owners
 *   GET  /billing/history          ledger + Stripe charges/invoices, merged, newest first
 *   GET  /margin?month=YYYY-MM     revenue from actual charges vs costs (default: this month)
 *   GET  /teams                    teams and their members
 *   POST /refunds                  { paymentRef, amountCents?, reason, nonce } — audited, keyed
 *
 * Shapes: `@builderforce/operations-contract` (tenantDetail). This file only translates HTTP; every
 * decision lives in `application/admin/tenantDetail/*`. These reads are PLATFORM-scoped by design:
 * the superadmin gate below is what authorises reading any one workspace.
 */
import { Hono, type Context } from 'hono';
import type { Env, HonoEnv } from '../../../env';
import { requestDb } from '../../../application/shared/dbHandle';
import { statementMonthOf } from '../../../application/billing/apiWallet/apiStatement';
import { loadBillingHistory } from '../../../application/admin/tenantDetail/billingHistory';
import { adminRefundAudit, issueAdminRefund } from '../../../application/admin/tenantDetail/issueAdminRefund';
import { loadTenantMargin } from '../../../application/admin/tenantDetail/tenantMargin';
import { loadTenantOverview, loadTenantTeams } from '../../../application/admin/tenantDetail/tenantOverview';
import { loadTenantPaymentIdentity, tenantPaymentsGateway } from '../../../application/admin/tenantDetail/tenantPaymentIdentity';
import { REFUND_REASONS } from '@builderforce/operations-contract';
import { getClientIp } from '../../middleware/requestClaims';
import { superAdminMiddleware } from '../../middleware/superAdminMiddleware';
import { parseBody, z } from '../requestBody';

const RefundBody = z.object({
  paymentRef: z.string().min(3).max(255),
  amountCents: z.number().int().positive().optional(),
  reason: z.enum(REFUND_REASONS),
  nonce: z.string().min(8).max(128),
});

const tenantIdOf = (c: Context<HonoEnv>): number | null => {
  const id = Number(c.req.param('tenantId'));
  return Number.isInteger(id) && id > 0 ? id : null;
};

const NOT_FOUND = { error: 'Workspace not found' } as const;

export function createTenantDetailRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', superAdminMiddleware);

  router.get('/overview', async (c) => {
    const tenantId = tenantIdOf(c);
    const overview = tenantId ? await loadTenantOverview(c.env as Env, requestDb(c), tenantId) : null;
    return overview ? c.json(overview) : c.json(NOT_FOUND, 404);
  });

  router.get('/billing/history', async (c) => {
    const tenantId = tenantIdOf(c);
    const history = tenantId ? await loadBillingHistory(c.env as Env, requestDb(c), tenantId) : null;
    return history ? c.json(history) : c.json(NOT_FOUND, 404);
  });

  router.get('/margin', async (c) => {
    const tenantId = tenantIdOf(c);
    if (!tenantId) return c.json(NOT_FOUND, 404);
    const month = c.req.query('month') || statementMonthOf(new Date());
    const report = await loadTenantMargin(c.env as Env, requestDb(c), tenantId, month);
    return report ? c.json(report) : c.json({ error: 'Unknown workspace or month (YYYY-MM)' }, 404);
  });

  router.get('/teams', async (c) => {
    const tenantId = tenantIdOf(c);
    return tenantId ? c.json(await loadTenantTeams(requestDb(c), tenantId)) : c.json(NOT_FOUND, 404);
  });

  router.post('/refunds', async (c) => {
    const tenantId = tenantIdOf(c);
    if (!tenantId) return c.json(NOT_FOUND, 404);
    const body = await parseBody(c, RefundBody);
    const db = requestDb(c);
    const env = c.env as Env;
    const actorUserId = (c.get('userId') as string | undefined) ?? null;
    const result = await issueAdminRefund({
      identity: await loadTenantPaymentIdentity(db, tenantId),
      gateway: tenantPaymentsGateway(env),
      actorUserId,
      audit: adminRefundAudit(db, actorUserId, tenantId, getClientIp(c)),
    }, body);
    return c.json(result, 201);
  });

  return router;
}
