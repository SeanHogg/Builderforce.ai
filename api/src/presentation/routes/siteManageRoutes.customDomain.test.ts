/**
 * HOST-G016 — custom domains are COMING SOON, and the ask is counted.
 *
 * `GET /site/domain` answers the coming-soon state (has this person asked, and where the site is
 * live meanwhile); `POST /site/domain/interest` records the ask for any project editor (DEVELOPER+)
 * and is refused to a viewer. The retired claim / verify / disconnect endpoints are gone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const h = vi.hoisted(() => ({
  role: 'developer',
  siteForProject: vi.fn(),
  getUserEmails: vi.fn(),
  getFeatureInterest: vi.fn(),
  registerFeatureInterest: vi.fn(),
  resolveActorFromContext: vi.fn(),
  listCollections: vi.fn(),
}));

vi.mock('../../application/ide/siteData', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/ide/siteData')>()),
  listCollections: h.listCollections,
}));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 7);
    c.set('userId', 'user-1');
    c.set('role', h.role);
    await next();
  },
}));
vi.mock('../../application/ide/siteTraffic', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/ide/siteTraffic')>()),
  siteForProject: h.siteForProject,
}));
vi.mock('../../application/knowledge/knowledgeNotifier', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/knowledge/knowledgeNotifier')>()),
  getUserEmails: h.getUserEmails,
}));
vi.mock('../../application/marketing/featureInterest', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/marketing/featureInterest')>()),
  getFeatureInterest: h.getFeatureInterest,
  registerFeatureInterest: h.registerFeatureInterest,
}));
vi.mock('../../application/activity/activityLog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/activity/activityLog')>()),
  resolveActorFromContext: h.resolveActorFromContext,
}));

import type { HonoEnv } from '../../env';
import { errorHandler } from '../middleware/errorHandler';
import { HOSTING_APEX } from '../../application/ide/siteHosting';
import { createSiteManageRoutes } from './siteManageRoutes';

const ACTOR = { type: 'human', ref: 'user-1', name: 'Ada' };
const ASKED = '2026-12-18T10:00:00.000Z';
const LIVE_URL = `https://acme.${HOSTING_APEX}`;

function call(method: string, path: string) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler as never);
  app.route('/api/projects', createSiteManageRoutes({} as never));
  return app.request(`/api/projects/42${path}`, { method }, {} as never);
}

beforeEach(() => {
  h.role = 'developer';
  h.siteForProject.mockReset().mockResolvedValue({ siteId: 9, subdomain: 'acme', customDomain: null });
  h.getUserEmails.mockReset().mockResolvedValue(['ada@example.com']);
  h.getFeatureInterest.mockReset().mockResolvedValue({ interested: false, registeredAt: null });
  h.registerFeatureInterest.mockReset().mockResolvedValue({ interested: true, registeredAt: ASKED });
  h.resolveActorFromContext.mockReset().mockResolvedValue(ACTOR);
  h.listCollections.mockReset().mockResolvedValue([{ id: 1, name: 'signups' }]);
});

const PENDING_SITE = { siteId: 9, subdomain: 'acme', customDomain: 'shop.example.com', customDomainStatus: 'pending_certificate' };

describe('regression: a custom domain that never went active is not handed out (HOST-G016)', () => {
  it('form endpoints point at the platform host, not a pending_certificate domain', async () => {
    h.siteForProject.mockResolvedValue(PENDING_SITE);
    const body = await (await call('GET', '/site/collections')).json() as { collections: Array<{ endpoint: string }> };
    expect(body.collections[0]!.endpoint).toBe(`${LIVE_URL}/__api/collections/signups`);
  });

  it('the coming-soon "live at" address is the platform host for a pending_certificate row', async () => {
    h.siteForProject.mockResolvedValue(PENDING_SITE);
    expect(await (await call('GET', '/site/domain')).json()).toMatchObject({ url: LIVE_URL });
  });

  it('an active custom domain is still used for form endpoints', async () => {
    h.siteForProject.mockResolvedValue({ ...PENDING_SITE, customDomainStatus: 'active' });
    const body = await (await call('GET', '/site/collections')).json() as { collections: Array<{ endpoint: string }> };
    expect(body.collections[0]!.endpoint).toBe('https://shop.example.com/__api/collections/signups');
  });
});

describe('GET /api/projects/:id/site/domain', () => {
  it('regression: answers coming soon with the live address, not a claim/DNS state', async () => {
    const res = await call('GET', '/site/domain');
    expect(res.status).toBe(200);
    const body = await res.json() as Record<string, unknown>;
    expect(body).toEqual({ status: 'coming_soon', interested: false, registeredAt: null, url: LIVE_URL });
    expect(body).not.toHaveProperty('instructions');
    expect(h.getFeatureInterest).toHaveBeenCalledWith({}, 'platform:custom-domain', 'ada@example.com');
  });

  it('reports a person who already asked', async () => {
    h.getFeatureInterest.mockResolvedValue({ interested: true, registeredAt: ASKED });
    expect(await (await call('GET', '/site/domain')).json()).toMatchObject({ interested: true, registeredAt: ASKED });
  });

  it('answers 404 for a project with no published site', async () => {
    h.siteForProject.mockResolvedValue(null);
    expect((await call('GET', '/site/domain')).status).toBe(404);
  });
});

describe('POST /api/projects/:id/site/domain/interest', () => {
  it('regression: a project editor records the ask and gets the coming-soon state', async () => {
    const res = await call('POST', '/site/domain/interest');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'coming_soon', interested: true, registeredAt: ASKED, url: LIVE_URL });
    expect(h.registerFeatureInterest).toHaveBeenCalledTimes(1);
    expect(h.registerFeatureInterest.mock.calls[0]![2]).toEqual({
      feature: 'platform:custom-domain', tenantId: 7, email: 'ada@example.com', actor: ACTOR, source: 'project:42', projectId: 42,
    });
  });

  it('regression: a viewer is refused and nothing is recorded', async () => {
    h.role = 'viewer';
    expect((await call('POST', '/site/domain/interest')).status).toBe(403);
    expect(h.registerFeatureInterest).not.toHaveBeenCalled();
  });

  it('refuses a caller that is not a person (no account email) and records nothing', async () => {
    h.getUserEmails.mockResolvedValue([]);
    expect((await call('POST', '/site/domain/interest')).status).toBe(403);
    expect(h.registerFeatureInterest).not.toHaveBeenCalled();
  });

  it('answers 404 for a project with no published site', async () => {
    h.siteForProject.mockResolvedValue(null);
    expect((await call('POST', '/site/domain/interest')).status).toBe(404);
    expect(h.registerFeatureInterest).not.toHaveBeenCalled();
  });
});

describe('regression: the platform-hosted custom-domain endpoints are retired', () => {
  it.each([
    ['PUT', '/site/domain'],
    ['POST', '/site/domain/verify'],
    ['DELETE', '/site/domain'],
  ])('%s %s no longer exists', async (method, path) => {
    expect((await call(method, path)).status).toBe(404);
    expect(h.registerFeatureInterest).not.toHaveBeenCalled();
  });
});
