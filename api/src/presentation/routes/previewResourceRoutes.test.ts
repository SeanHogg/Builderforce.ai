import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { Hono } from 'hono';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '../../application/shared/dbHandle';
import { TenantRole } from '../../domain/shared/types';
import type { Env, HonoEnv } from '../../env';
import { signJwt } from '../../infrastructure/auth/JwtService';
import { errorHandler } from '../middleware/errorHandler';
import { createPreviewResourceRoutes } from './previewResourceRoutes';

const bind = vi.hoisted(() => ({ db: undefined as DbHandle | undefined }));
vi.mock('../../infrastructure/database/connection', async (load) => ({
  ...(await load<typeof import('../../infrastructure/database/connection')>()), buildDatabase: () => bind.db,
}));
// Session activation and legal status are fixture inputs. JWT verification, live tenant
// membership, role checks, project/segment ownership and reservation storage are real.
vi.mock('../../application/auth/sessionRevocation', () => ({ resolveActiveToken: async () => ({ active: true, writes: Promise.resolve() }) }));
vi.mock('../../application/legal/termsAcceptance', () => ({ checkTermsAcceptance: async () => ({ needsAcceptance: false }) }));
vi.mock('../../infrastructure/auth/segmentResolver', () => ({ resolveSegment: async (_db: unknown, _tenant: number, claims: { companyId: string }) => claims.companyId }));

describe('authenticated preview resource routes', () => {
  it('admits only a signed developer in the owning tenant and segment on a shared scheduler', async () => {
    const sql = new PGlite();
    try {
      bind.db = drizzle(sql) as unknown as DbHandle;
      await sql.exec(await readFile(new URL('../../../migrations/1372_preview_resource_leases.sql', import.meta.url), 'utf8'));
      await sql.exec(`
        CREATE TABLE projects(id bigint primary key, tenant_id integer, segment_id text);
        CREATE TABLE users(id text primary key, is_superadmin boolean, usage_limits_exempt boolean, is_suspended boolean);
        CREATE TABLE tenant_members(user_id text, tenant_id integer, role text, is_active boolean, seat_kind varchar(16) NOT NULL DEFAULT 'seat');
        INSERT INTO projects VALUES (41,1,'alpha'),(42,2,'bravo'),(43,1,'other');
        INSERT INTO users VALUES ('u1',false),('u2',false);
        INSERT INTO tenant_members VALUES ('u1',1,'developer',true),('u2',2,'developer',true);
      `);
      const app = new Hono<HonoEnv>();
      app.route('/api/runtime/resource-leases', createPreviewResourceRoutes(bind.db));
      app.onError(errorHandler);
      const env = { JWT_SECRET: crypto.randomUUID() + crypto.randomUUID() } as Env;
      const token = (sub: string, tid: number, co: string, role = TenantRole.DEVELOPER) =>
        signJwt({ sub, tid, co, role }, env.JWT_SECRET);
      const [a, b, view] = await Promise.all([token('u1', 1, 'alpha'), token('u2', 2, 'bravo'), token('u1', 1, 'alpha', TenantRole.VIEWER)]);
      const post = (identity: string | null, action: string, body: object) => app.request('/api/runtime/resource-leases/' + action, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(identity ? { Authorization: 'Bearer ' + identity } : {}) },
        body: JSON.stringify(body),
      }, env, { waitUntil: () => undefined, passThroughOnException: () => undefined } as never);
      const resourceBudget = { cpuMillis: 4000, memoryMiB: 128, wallSeconds: 600, storageMiB: 64 };
      const key = { leaseId: crypto.randomUUID(), ownerId: crypto.randomUUID(), projectId: 41 };
      expect((await post(null, 'reserve', { ...key, resourceBudget })).status).toBe(401);
      expect((await post(view, 'reserve', { ...key, resourceBudget })).status).toBe(403);
      expect((await post(a, 'reserve', { ...key, resourceBudget })).status).toBe(200);
      expect((await post(b, 'reserve', { ...key, resourceBudget })).status).toBe(404);
      expect((await post(b, 'release', key)).status).toBe(404);
      expect((await post(a, 'release', { ...key, projectId: 43 })).status).toBe(404);
      const denied = await post(a, 'reserve', { ...key, leaseId: crypto.randomUUID(), resourceBudget });
      expect(denied.status).toBe(409);
      expect(await denied.json()).toMatchObject({ error: 'resourceBudget.quota', tenantLimit: { cpuMillis: 4000 } });
      const neighbor = { ...key, leaseId: crypto.randomUUID(), ownerId: crypto.randomUUID(), projectId: 42 };
      expect((await post(b, 'reserve', { ...neighbor, resourceBudget })).status).toBe(200);
      expect((await post(a, 'release', key)).status).toBe(200);
      expect((await sql.query<{ tenant_id: number }>('SELECT tenant_id::int FROM preview_resource_leases WHERE NOT released')).rows).toEqual([{ tenant_id: 2 }]);
    } finally {
      bind.db = undefined;
      await sql.close();
    }
  }, 240_000);
});
