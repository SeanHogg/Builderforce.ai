/**
 * API wallet routes — /api/api-balance
 *
 * The prepaid USD balance behind `bfk_*` API calls (zero-cost-platform §8): the balance, buying a
 * top-up (a hosted checkout whose amount the owner chooses, completed by the same two-step shape as
 * every pack — never an endpoint that takes an amount and credits it), the opt-in auto-reload rule
 * and the monthly statement. Owner / manager only: every route here is a purchase or a statement of
 * money against the workspace.
 */
import { Hono } from 'hono';
import { authMiddleware, requireRole } from '../middleware/authMiddleware';
import { TenantRole } from '../../domain/shared/types';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { completePrepaidPack, startPrepaidPack } from '../../application/billing/prepaidPacks';
import { apiTopUpPackId, apiTopUpProduct } from '../../application/billing/apiWallet/apiTopUpProduct';
import { MAXIMUM_API_TOP_UP_CENTS } from '../../application/billing/apiWallet/apiFunding';
import { API_MIN_TOP_UP_CENTS } from '../../application/pricing/apiPriceCard';
import { loadApiBalanceView } from '../../application/billing/apiWallet/apiBalanceView';
import { DEFAULT_CHARGES_PAGE_SIZE, MAX_CHARGES_PAGE_SIZE, loadApiCharges } from '../../application/billing/apiWallet/apiCharges';
import { getApiStatement, getAutoReloadView, updateAutoReloadRule } from '../../application/billing/apiWallet/apiBalanceService';
import { parseBody, parseQuery, z, zNonEmptyString, zOptionalString } from './requestBody';

const TopUpBody = z.object({
  amountCents: z.number().int().min(API_MIN_TOP_UP_CENTS).max(MAXIMUM_API_TOP_UP_CENTS),
  billingEmail: zOptionalString,
});
const CompleteBody = z.object({ sessionId: zNonEmptyString });
const cents = z.number().int().min(0).nullable();
const AutoReloadBody = z.object({
  enabled: z.boolean(),
  thresholdCents: cents,
  reloadCents: cents,
  monthlyCeilingCents: cents,
});
const ChargesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_CHARGES_PAGE_SIZE).default(DEFAULT_CHARGES_PAGE_SIZE),
});
const StatementQuery = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional() });

export function createApiBalanceRoutes(db: Db): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  router.use('*', authMiddleware);
  router.use('*', requireRole(TenantRole.MANAGER));

  router.get('/', async (c) =>
    c.json(await loadApiBalanceView(c.env as Env, db, c.get('tenantId') as number)));

  // A `PrepaidPackError` carries its own 4xx/503 `status`, which the global handler honours.
  router.post('/top-up', async (c) => {
    const body = await parseBody(c, TopUpBody);
    const checkout = await startPrepaidPack(db, c.env as Env, apiTopUpProduct, {
      tenantId: c.get('tenantId') as number,
      userId: c.get('userId') as string,
      packId: apiTopUpPackId(body.amountCents),
      billingEmail: body.billingEmail ?? null,
      appUrl: (c.env as Env).APP_URL ?? new URL(c.req.url).origin,
    });
    return c.json({ url: checkout.checkoutUrl, sessionId: checkout.sessionId });
  });

  router.get('/charges', async (c) => {
    const query = parseQuery(c, ChargesQuery);
    return c.json(await loadApiCharges(c.env as Env, db, c.get('tenantId') as number, query));
  });

  router.post('/top-up/complete', async (c) => {
    const body = await parseBody(c, CompleteBody);
    return c.json(await completePrepaidPack(db, c.env as Env, apiTopUpProduct, {
      tenantId: c.get('tenantId') as number,
      checkoutSessionId: body.sessionId,
    }));
  });

  router.get('/auto-reload', async (c) => c.json(await getAutoReloadView(db, c.get('tenantId') as number)));

  router.put('/auto-reload', async (c) => {
    const body = await parseBody(c, AutoReloadBody);
    return c.json(await updateAutoReloadRule(db, c.get('tenantId') as number, body));
  });

  router.get('/statement', async (c) => {
    const query = parseQuery(c, StatementQuery);
    return c.json(await getApiStatement(c.env as Env, db, c.get('tenantId') as number, query.month));
  });

  return router;
}
