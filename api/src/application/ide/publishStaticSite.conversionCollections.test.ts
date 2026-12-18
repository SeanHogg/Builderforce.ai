/**
 * HOST-G015 M6: a publish creates the collections a converted server's handlers use.
 * On a FIRST publish there was no site when the plan was applied, so the collections
 * could not be created then; the publish is the first moment a site row exists.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  ensureConversion: vi.fn(async () => undefined),
  claim: vi.fn(),
  current: [] as unknown[],
}));

vi.mock('../backend/serverConversion/publishSync', () => ({ syncServerConversionOnPublish: h.ensureConversion }));
vi.mock('../backend', () => ({ ensureProjectBackend: vi.fn(async () => undefined) }));
vi.mock('./appsDatabase', () => ({
  appsDatabaseOf: () => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => h.current }) }) }) }),
}));
vi.mock('./siteHosting', () => ({
  SITES_PREFIX: 'sites/',
  HOSTING_APEX: 'example.test',
  newVersionToken: () => 'v1',
  invalidateSite: vi.fn(async () => undefined),
  contentTypeFor: () => 'text/html',
}));
vi.mock('./siteData', () => ({ ensureDefaultCollection: vi.fn(async () => undefined) }));
vi.mock('./sitePublished', () => ({ invalidateProjectPublished: vi.fn(async () => undefined) }));
vi.mock('./siteSubdomainClaim', () => ({
  choosePublishSubdomain: vi.fn(async () => ({ ok: true, subdomain: 'todos' })),
  claimSiteRow: h.claim,
}));
vi.mock('./siteReleases', () => ({ recordSiteRelease: vi.fn(async () => undefined) }));
vi.mock('./siteLandingPage', () => ({ SITE_LANDING_KEY: '__landing.html', landingPageForProject: vi.fn(async () => null) }));
vi.mock('../replay/prescriptionReleaseHooks', () => ({ noteComposerPublish: vi.fn(async () => undefined) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { publishStaticSite } from './publishStaticSite';

const db = {
  update: () => ({ set: () => ({ where: async () => undefined }) }),
  execute: async () => undefined,
};
const bucket = { put: vi.fn(async () => undefined), list: vi.fn(async () => ({ objects: [] })), delete: vi.fn(async () => undefined) };

const publish = () => publishStaticSite({
  env: {} as never,
  db: db as never,
  bucket: bucket as never,
  projectId: 7,
  tenantId: 3,
  projectName: 'todos',
  assets: [{ path: 'index.html', body: '<html></html>', size: 13 }],
});

beforeEach(() => {
  vi.clearAllMocks();
  h.current = [];
  h.claim.mockResolvedValue({ ok: true, row: [{ id: 11 }] });
});

describe('publishStaticSite — converted-server collections', () => {
  it('regression: a first publish creates the conversion collections for the project', async () => {
    const result = await publish();
    expect(result.ok).toBe(true);
    expect(h.ensureConversion).toHaveBeenCalledTimes(1);
    expect(h.ensureConversion).toHaveBeenCalledWith({ env: {}, db, bucket, tenantId: 3, projectId: 7 });
  });

  it('regression: a republish creates them too', async () => {
    h.current = [{ subdomain: 'todos', landingObjectId: null }];
    await publish();
    expect(h.ensureConversion).toHaveBeenCalledTimes(1);
  });

  it('does not create them when the subdomain was lost to another project', async () => {
    h.claim.mockResolvedValue({ ok: false, status: 409, error: 'taken' });
    const result = await publish();
    expect(result.ok).toBe(false);
    expect(h.ensureConversion).not.toHaveBeenCalled();
  });
});
