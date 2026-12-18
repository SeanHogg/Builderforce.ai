/**
 * Live preview is decided PER EXECUTION by whether its project is published — never by a
 * deployment-wide switch. The real read-through cache runs here (L1, no KV bound), so the
 * caching and its invalidation are exercised, not stubbed. Every test uses its own
 * execution and project ids because the L1 outlives a single test.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  executionTaskRef: vi.fn(),
  publishedSiteRecord: vi.fn(),
  invalidateSite: vi.fn(async (_env: unknown, _subdomain: string) => undefined),
  invalidateCustomDomain: vi.fn(async (_env: unknown, _domain: string) => undefined),
}));
// The delete-safe variants the purge calls: recorded on their own spies, and also counted on the
// plain-drop spies so the cases that count "one drop per host" read the same.
const hAfterDelete = vi.hoisted(() => ({
  invalidateSiteAfterDelete: vi.fn(),
  invalidateCustomDomainAfterDelete: vi.fn(),
}));

vi.mock('./sandbox/executionRolloutTask', () => ({ executionTaskRef: h.executionTaskRef }));
vi.mock('../ide/siteHosting', () => ({
  publishedSiteRecord: h.publishedSiteRecord,
  SITE_HOST_COLUMNS: {},
  invalidateSite: h.invalidateSite,
  invalidateCustomDomain: h.invalidateCustomDomain,
  invalidateSiteAfterDelete: async (env: unknown, subdomain: string) => {
    hAfterDelete.invalidateSiteAfterDelete(env, subdomain);
    await h.invalidateSite(env, subdomain);
  },
  invalidateCustomDomainAfterDelete: async (env: unknown, hostname: string) => {
    hAfterDelete.invalidateCustomDomainAfterDelete(env, hostname);
    await h.invalidateCustomDomain(env, hostname);
  },
}));
vi.mock('../ide/appsDatabase', () => ({ appsDatabaseOf: (db: unknown) => db }));
vi.mock('../ide/workspaceStore', () => ({ workspacePrefix: (id: number) => `ide/projects/${id}/` }));
vi.mock('./previewSessions', () => ({ touchPreviewSession: vi.fn() }));
vi.mock('../../infrastructure/database/connection', () => ({
  buildDatabase: vi.fn(() => ({})),
  // The cascade's handle: no sibling split, as for any test double.
  siblingDatabaseOf: (core: unknown) => core,
}));

import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { previewAccess, previewEnabled, previewIngressConfigured, previewRefusalMessage } from './previewIngress';
import { PREVIEW_EXECUTION_REF_TTL, PREVIEW_UNPUBLISHED_MESSAGE, previewExecutionRefCacheKey } from './previewPublished';
import { invalidateProjectPublished, isPublishedSite, projectPublishedCacheKey } from '../ide/sitePublished';
import { r2ProjectStoragePurge } from '../ide/projectStorage';
import { cascadeProjectDelete } from '../shared/siblingCascade';
import { fakeDb } from '../../../test/fakeDb';

const container = {} as Env['AGENT_CONTAINER'];
const db = {} as Db;
const env = (extra: Partial<Env> = {}): Env => ({ AGENT_CONTAINER: container, ...extra }) as Env;
const PUBLISHED = { status: 'active', publishedAt: new Date('2026-12-01T00:00:00Z') };

/** The execution belongs to `ref`; the site row exists only for its OWNER tenant. */
function world(ref: { taskId: number; projectId: number; tenantId: number } | undefined, site: typeof PUBLISHED | { status: string; publishedAt: Date | null } | null, siteTenantId = ref?.tenantId) {
  h.executionTaskRef.mockResolvedValue(ref);
  h.publishedSiteRecord.mockImplementation(async (_db: unknown, tenantId: number, projectId: number) =>
    (site && ref && tenantId === siteTenantId && projectId === ref.projectId ? site : null));
}

beforeEach(() => {
  h.executionTaskRef.mockReset();
  h.publishedSiteRecord.mockReset();
});

describe('previewAccess — the published gate', () => {
  it('allows an execution whose project is published by its own tenant', async () => {
    world({ taskId: 1001, projectId: 2001, tenantId: 3 }, PUBLISHED);
    expect(await previewAccess(env(), 3001, { tenantId: 3 }, db)).toEqual({ ok: true });
    expect(h.executionTaskRef).toHaveBeenCalledWith(db, 3001, { tenantId: 3 });
    expect(h.publishedSiteRecord).toHaveBeenCalledWith(db, 3, 2001);
  });

  it('refuses a project with no site, naming the reason in plain words', async () => {
    world({ taskId: 1002, projectId: 2002, tenantId: 3 }, null);
    const access = await previewAccess(env(), 3002, { tenantId: 3 }, db);
    expect(access).toEqual({ ok: false, reason: 'unpublished' });
    expect(previewRefusalMessage(access as Exclude<typeof access, { ok: true }>)).toBe(PREVIEW_UNPUBLISHED_MESSAGE);
    expect(PREVIEW_UNPUBLISHED_MESSAGE).toBe('Live preview is available once this project is published.');
  });

  it('refuses a draft: a reserved address with no published_at is not published', async () => {
    world({ taskId: 1003, projectId: 2003, tenantId: 3 }, { status: 'active', publishedAt: null });
    expect(await previewAccess(env(), 3003, { tenantId: 3 }, db)).toEqual({ ok: false, reason: 'unpublished' });
  });

  it("refuses a site whose status is not 'active'", async () => {
    world({ taskId: 1004, projectId: 2004, tenantId: 3 }, { status: 'disabled', publishedAt: new Date() });
    expect(await previewAccess(env(), 3004, { tenantId: 3 }, db)).toEqual({ ok: false, reason: 'unpublished' });
  });

  it("refuses when the published site belongs to ANOTHER tenant — the execution's tenant is the one asked", async () => {
    world({ taskId: 1005, projectId: 2005, tenantId: 3 }, PUBLISHED, 8);
    expect(await previewAccess(env(), 3005, 'share_token', db)).toEqual({ ok: false, reason: 'unpublished' });
    expect(h.executionTaskRef).toHaveBeenCalledWith(db, 3005, 'share_token');
    expect(h.publishedSiteRecord).toHaveBeenCalledWith(db, 3, 2005);
  });

  it('allows an operator allow-listed execution even when unpublished, without any lookup', async () => {
    world({ taskId: 1006, projectId: 2006, tenantId: 3 }, null);
    expect(await previewAccess(env({ PREVIEW_INGRESS_EXECUTIONS: '7, 3006' }), 3006, { tenantId: 3 }, db)).toEqual({ ok: true });
    expect(h.executionTaskRef).not.toHaveBeenCalled();
    expect(h.publishedSiteRecord).not.toHaveBeenCalled();
  });

  it('allows an operator allow-listed task even when unpublished, without reading the site', async () => {
    world({ taskId: 1007, projectId: 2007, tenantId: 3 }, null);
    expect(await previewAccess(env({ PREVIEW_INGRESS_TASKS: '1007' }), 3007, { tenantId: 3 }, db)).toEqual({ ok: true });
    expect(h.publishedSiteRecord).not.toHaveBeenCalled();
  });

  it('refuses without the container binding, before any lookup', async () => {
    world({ taskId: 1008, projectId: 2008, tenantId: 3 }, PUBLISHED);
    expect(await previewAccess({} as Env, 3008, { tenantId: 3 }, db)).toEqual({ ok: false, reason: 'no_container' });
    expect(await previewEnabled({ PREVIEW_INGRESS_EXECUTIONS: '3008' } as Env, 3008, { tenantId: 3 }, db)).toBe(false);
    expect(h.executionTaskRef).not.toHaveBeenCalled();
  });

  it('refuses an execution outside the scope (or unknown) as not enabled, never as unpublished', async () => {
    world(undefined, null);
    const access = await previewAccess(env(), 3009, { tenantId: 3 }, db);
    expect(access).toEqual({ ok: false, reason: 'no_execution' });
    expect(previewRefusalMessage(access as Exclude<typeof access, { ok: true }>)).toBe('Live preview is not enabled.');
    expect(await previewAccess(env(), undefined, 'share_token', db)).toEqual({ ok: false, reason: 'no_execution' });
  });

  it('treats the container binding alone as "configured" — no flag is consulted', () => {
    expect(previewIngressConfigured(env())).toBe(true);
    expect(previewIngressConfigured({ PREVIEW_INGRESS_ENABLED: 'true' } as unknown as Env)).toBe(false);
  });

  it('regression: the retired global PREVIEW_INGRESS_ENABLED flag no longer enables anything', async () => {
    world({ taskId: 1011, projectId: 2011, tenantId: 3 }, null);
    const flagged = env({ PREVIEW_INGRESS_ENABLED: 'true' } as unknown as Partial<Env>);
    expect(await previewAccess(flagged, 3011, { tenantId: 3 }, db)).toEqual({ ok: false, reason: 'unpublished' });
    expect(await previewEnabled(flagged, 3011, 'share_token', db)).toBe(false);
  });
});

describe('previewAccess — caching (it runs on every proxied asset and HMR request)', () => {
  it('resolves the execution and the published state once, then serves both from the cache', async () => {
    world({ taskId: 1020, projectId: 2020, tenantId: 3 }, PUBLISHED);
    for (let i = 0; i < 5; i++) expect(await previewEnabled(env(), 3020, { tenantId: 3 }, db)).toBe(true);
    expect(h.executionTaskRef).toHaveBeenCalledTimes(1);
    expect(h.publishedSiteRecord).toHaveBeenCalledTimes(1);
  });

  it('keys the execution resolution by scope, so a tenant-scoped answer never serves a share-token read', () => {
    expect(previewExecutionRefCacheKey(5, { tenantId: 3 })).not.toBe(previewExecutionRefCacheKey(5, 'share_token'));
    expect(previewExecutionRefCacheKey(5, { tenantId: 3 })).not.toBe(previewExecutionRefCacheKey(5, { tenantId: 4 }));
    expect(projectPublishedCacheKey(9, 3)).not.toBe(projectPublishedCacheKey(9, 4));
  });

  it('regression: publishing drops the cached "unpublished" answer', async () => {
    world({ taskId: 1021, projectId: 2021, tenantId: 3 }, null);
    expect(await previewEnabled(env(), 3021, { tenantId: 3 }, db)).toBe(false);
    world({ taskId: 1021, projectId: 2021, tenantId: 3 }, PUBLISHED);
    expect(await previewEnabled(env(), 3021, { tenantId: 3 }, db)).toBe(false);
    await invalidateProjectPublished(env(), 2021, 3);
    expect(await previewEnabled(env(), 3021, { tenantId: 3 }, db)).toBe(true);
  });

  it('regression: unpublishing (deleting the project and its site) drops the cached "published" answer in the cascade', async () => {
    world({ taskId: 1022, projectId: 2022, tenantId: 3 }, PUBLISHED);
    expect(await previewEnabled(env(), 3022, { tenantId: 3 }, db)).toBe(true);
    world({ taskId: 1022, projectId: 2022, tenantId: 3 }, null);
    // Cached: without the writer's invalidation the stale answer would stand.
    expect(await previewEnabled(env(), 3022, { tenantId: 3 }, db)).toBe(true);

    // Every project delete passes through the cascade — no storage purge wired, none planned.
    await cascadeProjectDelete(fakeDb() as unknown as Db, env(), 3, [2022], []);

    expect(await previewEnabled(env(), 3022, { tenantId: 3 }, db)).toBe(false);
  });

  it('regression: the storage purge no longer drops the published verdict itself (the cascade is the one place)', async () => {
    world({ taskId: 1024, projectId: 2024, tenantId: 3 }, PUBLISHED);
    expect(await previewEnabled(env(), 3024, { tenantId: 3 }, db)).toBe(true);
    world({ taskId: 1024, projectId: 2024, tenantId: 3 }, null);

    const { buildDatabase } = await import('../../infrastructure/database/connection');
    const site = { r2Prefix: 'sites/app2/v1/', subdomain: 'app2', customDomain: null };
    vi.mocked(buildDatabase).mockReturnValue({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [site] }) }) }),
    } as unknown as Db);
    const bucket = { list: async () => ({ objects: [], truncated: false }), delete: async () => undefined } as unknown as R2Bucket;
    const purge = r2ProjectStoragePurge({ UPLOADS: bucket } as Env & { UPLOADS: R2Bucket });
    await purge!.run(await purge!.plan(2024), 2024);

    expect(await previewEnabled(env(), 3024, { tenantId: 3 }, db)).toBe(true);
  });

  it('regression: the storage purge plans and deletes R2 prefixes only — it drops no host cache', async () => {
    h.invalidateSite.mockClear();
    h.invalidateCustomDomain.mockClear();
    const { buildDatabase } = await import('../../infrastructure/database/connection');
    const site = { r2Prefix: 'sites/shop/v1/' };
    vi.mocked(buildDatabase).mockReturnValue({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [site] }) }) }),
    } as unknown as Db);
    const bucket = { list: async () => ({ objects: [], truncated: false }), delete: async () => undefined } as unknown as R2Bucket;
    const purge = r2ProjectStoragePurge({ UPLOADS: bucket } as Env & { UPLOADS: R2Bucket });

    const prefixes = await purge!.plan(2023);
    expect(prefixes).toEqual(['ide/projects/2023/', 'sites/shop/v1/']);
    await purge!.run(prefixes, 2023);

    expect(h.invalidateSite).not.toHaveBeenCalled();
    expect(h.invalidateCustomDomain).not.toHaveBeenCalled();
  });

  it('regression: the cascade drops the host caches of the deleted sites through the delete-safe (now + later) variants', async () => {
    hAfterDelete.invalidateSiteAfterDelete.mockClear();
    hAfterDelete.invalidateCustomDomainAfterDelete.mockClear();
    // The site delete's RETURNING rows name the hosts; the two telemetry updates return nothing.
    const db = fakeDb([[{ subdomain: 'gone', customDomain: 'gone.example.com' }], [], []]);

    await cascadeProjectDelete(db as unknown as Db, env(), 3, [2025], []);

    expect(db.calls[0]).toMatchObject({ kind: 'delete', chain: ['where', 'returning'] });
    expect(hAfterDelete.invalidateSiteAfterDelete).toHaveBeenCalledTimes(1);
    expect(hAfterDelete.invalidateSiteAfterDelete.mock.calls[0]?.[1]).toBe('gone');
    expect(hAfterDelete.invalidateCustomDomainAfterDelete).toHaveBeenCalledTimes(1);
    expect(hAfterDelete.invalidateCustomDomainAfterDelete.mock.calls[0]?.[1]).toBe('gone.example.com');
  });

  it('regression: a host lookup re-cached just after the first drop is dropped again LATE_WRITE_RECHECK_MS later', async () => {
    // The REAL siteHosting over the real (L1) cache: only the module-wide mock is bypassed.
    const real = await vi.importActual<typeof import('../ide/siteHosting')>('../ide/siteHosting');
    const { LATE_WRITE_RECHECK_MS } = await import('../../infrastructure/cache/readThroughCache');
    const { buildDatabase } = await import('../../infrastructure/database/connection');
    const row = {
      siteId: 1, projectId: 2026, tenantId: 3, r2Prefix: 'sites/late/v1/', status: 'active',
      versionToken: 'v1', indexDocument: 'index.html', landingObjectId: null,
    };
    let rows: unknown[] = [row];
    vi.mocked(buildDatabase).mockReturnValue({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
    } as unknown as Db);

    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      expect(await real.lookupSite(env(), 'late-sub')).toEqual(row);
      expect(await real.lookupSiteByCustomDomain(env(), 'late.example.com')).toEqual(row);

      // The delete commits and the purge drops both host caches...
      await real.invalidateSiteAfterDelete(env(), 'late-sub');
      await real.invalidateCustomDomainAfterDelete(env(), 'late.example.com');
      // ...but a lookup that read the row before the delete committed writes it back just after.
      expect(await real.lookupSite(env(), 'late-sub')).toEqual(row);
      expect(await real.lookupSiteByCustomDomain(env(), 'late.example.com')).toEqual(row);
      rows = [];
      // Served stale until the second drop runs.
      expect(await real.lookupSite(env(), 'late-sub')).toEqual(row);

      await vi.advanceTimersByTimeAsync(LATE_WRITE_RECHECK_MS);

      expect(await real.lookupSite(env(), 'late-sub')).toBeNull();
      expect(await real.lookupSiteByCustomDomain(env(), 'late.example.com')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('regression: the execution → project ref is cached for 60 s, not 300 s, in both L1 and KV', () => {
    expect(PREVIEW_EXECUTION_REF_TTL).toEqual({ kvTtlSeconds: 60, l1TtlMs: 60_000 });
  });
});

describe('isPublishedSite', () => {
  it('is active AND published_at, nothing less', () => {
    expect(isPublishedSite(PUBLISHED)).toBe(true);
    expect(isPublishedSite({ status: 'active', publishedAt: '2026-12-01T00:00:00Z' })).toBe(true);
    expect(isPublishedSite({ status: 'active', publishedAt: null })).toBe(false);
    expect(isPublishedSite({ status: 'disabled', publishedAt: new Date() })).toBe(false);
    expect(isPublishedSite(null)).toBe(false);
  });
});
