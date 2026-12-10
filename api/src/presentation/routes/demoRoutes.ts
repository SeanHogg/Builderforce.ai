import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { Hono } from 'hono';
import type { MiddlewareHandler } from 'hono';
import type { Env, HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { salesLeads } from '../../infrastructure/database/schema';
import { isValidVisitorId } from '../../application/marketing/MarketingService';
import {
  demoAccountsEnabled,
  getDemoSessionTarget,
  reseedDemoTenants,
} from '../../application/demo/demoSeedService';
import { isDemoPersona } from '../../application/demo/demoPersonas';
import { triggerOperation } from '../../application/operations/triggerOperation';
import { recordVisitorEvent } from '../../application/marketing/VisitorEventService';
import { mintWebSessionToken } from '../../infrastructure/auth/webSessionToken';
import { mintTenantSessionToken } from '../../infrastructure/auth/tenantSessionToken';
import { superAdminMiddleware } from '../middleware/superAdminMiddleware';
import { claimsFromContext, getClientIp } from '../middleware/requestClaims';
import { parseOptionalBody, z, zOptionalString } from './requestBody';

/** `isDemoPersona` / `isValidVisitorId` answer their own 400s, so both stay optional. */
const DemoSessionBody = z.object({
  persona: z.string().nullish(),
  visitorId: z.string().nullish(),
});

/** Every free-text field was trimmed and `null` read as absent — `zOptionalString`
 *  is exactly that, so a form posting `company: null` still lands its lead. */
const DemoLeadBody = z.object({
  name: zOptionalString,
  email: zOptionalString,
  company: zOptionalString,
  interest: zOptionalString,
  message: zOptionalString,
  source: zOptionalString,
  visitorId: z.string().nullish(),
});

/**
 * Sales-cycle demo accounts (migration 0360) — PUBLIC routes for the marketing
 * shell:
 *
 *   POST /session  — one-click entry into a seeded persona demo tenant. Mints a
 *                    real (short-lived) web + tenant session for the shared demo
 *                    user, so the visitor explores the actual product, not a
 *                    recording. Changes they make are wiped on the next reseed.
 *   POST /leads    — "book a demo with sales" capture (also newsletter-adjacent
 *                    exit-intent leads).
 *   POST /reseed   — wipe + reseed all persona tenants. Guarded: deploy-hook
 *                    secret header OR a superadmin web token.
 *
 * Funnel telemetry is NOT here. It used to be (`POST /events`), and it was the
 * same append-only per-visitor stream the whole site needed — so it moved to
 * `POST /api/visitor/events` (migration 1109) and the demo posts there with its
 * persona attached. Two validators and two abuse ceilings for one stream was the
 * duplication; the demo's funnel is now one persona-shaped slice of the site's.
 *
 * Abuse control mirrors the guest-chat pattern: per-IP daily KV counters
 * (fail-open when KV is unbound, matching GuestChatService).
 */

const DEMO_SESSION_TTL_SECONDS = 3600;

const IP_LIMITS = {
  session: 30,
  lead: 10,
} as const;

/** Per-IP daily counter in KV; returns false when over the limit. Fail-open. */
async function bumpIpCounter(env: Env, bucket: keyof typeof IP_LIMITS, ip: string | null, weight = 1): Promise<boolean> {
  const kv = env.AUTH_CACHE_KV;
  if (!kv || !ip) return true;
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const key = `demo:${bucket}:ip:${day}:${ip}`;
  try {
    const current = Number((await kv.get(key)) ?? '0');
    if (current >= IP_LIMITS[bucket]) return false;
    await kv.put(key, String(current + weight), { expirationTtl: 86_400 });
  } catch {
    return true;
  }
  return true;
}

/** Deploy-hook secret OR superadmin web token may trigger a reseed. */
const reseedGuard: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const secret = c.env.DEMO_RESEED_SECRET;
  const header = c.req.header('x-demo-reseed-secret');
  if (secret && header && header === secret) return next();
  return superAdminMiddleware(c, next);
};

export function createDemoRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // One-click demo session: resolve the persona tenant (seeding it if this is a
  // fresh environment) and mint real web + tenant sessions for the demo user.
  router.post('/session', async (c) => {
    if (!demoAccountsEnabled(c.env)) {
      return c.json({ error: 'Demo accounts are disabled.', code: 'demo_disabled' }, 503);
    }
    const body = await parseOptionalBody(c, DemoSessionBody);
    if (!isDemoPersona(body.persona)) return c.json({ error: 'Unknown demo persona' }, 400);
    if (!isValidVisitorId(body.visitorId)) return c.json({ error: 'Invalid visitor id' }, 400);

    const claims = claimsFromContext(c);
    if (!(await bumpIpCounter(c.env, 'session', claims.ipAddress))) {
      return c.json({ error: 'Demo session limit reached for today.', code: 'demo_limit_reached' }, 429);
    }

    const target = await getDemoSessionTarget(c.env, body.persona);
    // The weekly automatic clean: throttled to once a week by the operation's own
    // `minIntervalMs`, so this is a no-op on almost every sign-in. A reseed upserts
    // the demo user and tenant in place, so the session minted below survives it.
    void triggerOperation(c.env as Env, c.executionCtx, 'demo-reseed-weekly', 'lazy');
    const db = requestDb(c);
    const [web, tenant] = [
      await mintWebSessionToken(db, c.env.JWT_SECRET, {
        userId: target.userId,
        email: target.email,
        username: target.username,
        sessionName: `Demo: ${target.persona}`,
        userAgent: claims.userAgent,
        ipAddress: claims.ipAddress,
        expiresIn: DEMO_SESSION_TTL_SECONDS,
      }),
      await mintTenantSessionToken(db, c.env.JWT_SECRET, {
        userId: target.userId,
        tenantId: target.tenantId,
        userAgent: claims.userAgent,
        ipAddress: claims.ipAddress,
        expiresIn: DEMO_SESSION_TTL_SECONDS,
      }),
    ];

    const visitorId = body.visitorId;
    c.executionCtx.waitUntil(
      recordVisitorEvent(db, c.env as Env, {
        visitorId,
        persona: target.persona,
        kind: 'demo_start',
        path: target.entryPath,
      }).catch((error) => {
        reportCaughtError(error, { source: "presentation/routes/demoRoutes.ts", operation: "createDemoRoutes" });
      }),
    );

    return c.json({
      persona: target.persona,
      entryPath: target.entryPath,
      expiresInSeconds: DEMO_SESSION_TTL_SECONDS,
      webToken: web.token,
      tenantToken: tenant.token,
      user: {
        id: target.userId,
        email: target.email,
        username: target.username,
        displayName: target.displayName,
        avatarUrl: null,
        bio: null,
        isSuperadmin: false,
      },
      tenant: {
        id: target.tenantId,
        name: target.tenantName,
        slug: target.tenantSlug,
        role: 'owner',
        plan: target.plan,
      },
    });
  });

  // "Book a demo" / sales-contact capture.
  router.post('/leads', async (c) => {
    const body = await parseOptionalBody(c, DemoLeadBody);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 200) : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 320) : '';
    if (!name) return c.json({ error: 'Name is required' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: 'A valid email is required' }, 400);

    if (!(await bumpIpCounter(c.env, 'lead', getClientIp(c)))) {
      return c.json({ error: 'Too many requests today.', code: 'demo_limit_reached' }, 429);
    }

    await requestDb(c).insert(salesLeads).values({
      name,
      email,
      company: typeof body.company === 'string' ? body.company.trim().slice(0, 200) || null : null,
      interest: typeof body.interest === 'string' ? body.interest.trim().slice(0, 64) || null : null,
      message: typeof body.message === 'string' ? body.message.trim().slice(0, 5000) || null : null,
      source: typeof body.source === 'string' ? body.source.trim().slice(0, 64) || null : null,
      locale: (c.req.header('x-builderforce-locale') ?? '').slice(0, 5) || null,
      visitorId: isValidVisitorId(body.visitorId) ? body.visitorId : null,
    });
    return c.json({ ok: true });
  });

  // Wipe + reseed all persona demo tenants (deploy hook / superadmin).
  router.post('/reseed', reseedGuard, async (c) => {
    const result = await reseedDemoTenants(c.env);
    return c.json(result);
  });

  return router;
}
