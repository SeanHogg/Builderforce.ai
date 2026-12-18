/**
 * Security review MED-1 / MED-2 / LOW-4, end to end through `requireTenantAccess` with the REAL
 * membership resolver and admin-issuer check (only the key lookup, the cache layer and the database
 * are doubles). WHO a `bfk_*` key runs as when its creator is not an active member:
 *   - a removed member's key → refused, even when the creator is a live superadmin;
 *   - a key minted from the admin console (`adminIssued`) by a live, unsuspended superadmin → DEVELOPER;
 *   - the same key once its creator is suspended or demoted → refused;
 *   - a suspended member's key → refused (a suspended user has no membership);
 *   - a workspace header naming another tenant the creator is not a member of → 403, and the
 *     admin-issuer fallback is never consulted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type FakeDb } from '../../../test/fakeDb';
import { TenantRole } from '../../domain/shared/types';

const mocks = vi.hoisted(() => ({
  bfkEnvelope: null as null | { ok: true; payload: Record<string, unknown> },
  getOrSetCached: vi.fn(async (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader()),
}));

vi.mock('../../infrastructure/auth/keyResolutionCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/auth/keyResolutionCache')>()),
  // The `bfk` key row is the fixture; the membership (`jwt`) regime loads through to the database.
  resolveKeyCached: vi.fn(async (_env: unknown, type: string, _hash: string, loader: () => Promise<unknown>) =>
    (type === 'bfk' ? mocks.bfkEnvelope : loader())),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: mocks.getOrSetCached,
}));
vi.mock('../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: vi.fn(async () => ({})) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('./tenantApiKeyService', async (orig) => ({
  ...(await orig<typeof import('./tenantApiKeyService')>()),
  touchTenantApiKey: vi.fn(async () => {}),
}));

import { requireTenantAccess, TenantAccessError } from './gatewayAccess';
import { adminIssuerCacheKey } from '../../infrastructure/auth/superadminFlag';

/** The key's tenant (42), its creator, and a database answering the reads in order. */
function ctx(db: FakeDb, headers: Record<string, string> = {}) {
  const all: Record<string, string> = { Authorization: 'Bearer bfk_non_member_test', ...headers };
  return {
    env: { JWT_SECRET: 'test-secret' },
    req: { header: (n: string) => all[n] },
    executionCtx: { waitUntil: () => undefined },
    get: (k: string) => (k === 'db' ? db : undefined),
    set: () => undefined,
  } as never;
}

function key(over: Record<string, unknown> = {}) {
  mocks.bfkEnvelope = {
    ok: true,
    payload: { id: 'kid', tenantId: 42, allowedOrigins: null, scopes: null, createdByUserId: 'creator-1', client: null, adminIssued: false, ...over },
  };
}

const member = (over: Record<string, unknown> = {}) =>
  ({ userId: 'creator-1', role: 'developer', seatKind: 'seat', isSuperadmin: false, isSuspended: false, limitsExempt: false, ...over });
const user = (over: Record<string, unknown> = {}) => ({ isSuperadmin: true, isSuspended: false, limitsExempt: false, ...over });

const adminIssuerConsulted = () =>
  mocks.getOrSetCached.mock.calls.some((call) => call[1] === adminIssuerCacheKey('creator-1'));

beforeEach(() => {
  mocks.getOrSetCached.mockClear();
  mocks.bfkEnvelope = null;
});

describe('requireTenantAccess — a bfk_* key whose creator is not an active member', () => {
  it('regression: a removed member\'s key is refused, even though its creator is a live superadmin', async () => {
    key({ adminIssued: false });
    const db = fakeDb([[], [user()]]); // not a member of 42; would vouch if asked
    await expect(requireTenantAccess(ctx(db))).rejects.toThrow(/no longer an active member/);
    expect(adminIssuerConsulted()).toBe(false);
  });

  it('regression: an admin-console key from a live, unsuspended superadmin runs as an anonymous DEVELOPER', async () => {
    key({ adminIssued: true });
    const db = fakeDb([[], [user({ limitsExempt: true })]]);
    const access = await requireTenantAccess(ctx(db));
    expect(access.role).toBe(TenantRole.DEVELOPER);
    expect(access.isSuperadmin).toBe(false);
    expect(access.userId).toBeNull();
    expect(access.limitsExempt).toBe(true);
    expect(access.tenantId).toBe(42);
  });

  it('regression: an admin-console key whose superadmin was suspended is refused', async () => {
    key({ adminIssued: true });
    const db = fakeDb([[], [user({ isSuspended: true })]]);
    await expect(requireTenantAccess(ctx(db))).rejects.toThrow(/no longer an active member/);
  });

  it('regression: an admin-console key whose creator was demoted from superadmin is refused', async () => {
    key({ adminIssued: true });
    const db = fakeDb([[], [user({ isSuperadmin: false })]]);
    await expect(requireTenantAccess(ctx(db))).rejects.toThrow(/no longer an active member/);
  });

  it('regression: a suspended member\'s key is refused (a suspended user has no membership)', async () => {
    key({ adminIssued: false });
    const db = fakeDb([[member({ role: 'owner', isSuspended: true })]]);
    await expect(requireTenantAccess(ctx(db))).rejects.toThrow(/no longer an active member/);
  });

  it('an unsuspended member\'s key runs as that member', async () => {
    key({ adminIssued: false });
    const db = fakeDb([[member({ role: 'owner' })]]);
    const access = await requireTenantAccess(ctx(db));
    expect(access.role).toBe(TenantRole.OWNER);
    expect(access.userId).toBe('creator-1');
  });

  it('regression: a workspace header naming another tenant with a non-member creator is a 403, and the admin-issuer fallback is never consulted', async () => {
    // An editor key (device client, unrestricted, server-only) — and admin-marked, so only the order of checks keeps the fallback out.
    key({ client: 'vscode', adminIssued: true });
    const db = fakeDb([[], [user()]]); // not a member of 77; would vouch if asked

    const err = await requireTenantAccess(ctx(db, { 'x-builderforce-workspace': '77' })).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(TenantAccessError);
    expect((err as TenantAccessError).status).toBe(403);
    expect((err as TenantAccessError).code).toBe('workspace_not_member');
    expect(adminIssuerConsulted()).toBe(false);
    expect(db.remaining()).toBe(1); // the users read was never issued
  });
});
