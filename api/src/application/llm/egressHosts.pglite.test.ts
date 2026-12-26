/** Which connected host may carry a provider call: a manager's, or the caller's own. */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const box = vi.hoisted(() => ({ db: null as unknown, reads: 0, report: vi.fn() }));
vi.mock('../../infrastructure/database/connection', async (original) => ({
  ...(await original<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => { box.reads += 1; return box.db; },
}));
vi.mock('../observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: box.report,
}));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { membershipChanged } from '../tenant/membershipChanged';
import { hostIdsAllowedFor, onlineAgentHostId, onlyUntrustedHostsOnline, untrustedHostReasons } from './egressHosts';
import { buildHostEgressForVendors } from './hostEgress';

const env = {} as Env;
const TENANT = 7;
let pg: PGlite;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE agent_hosts (
      id serial PRIMARY KEY, tenant_id integer, status text DEFAULT 'active', registered_by text,
      connected boolean DEFAULT true, connected_at timestamp, last_seen_at timestamp DEFAULT now()
    );
    CREATE TABLE tenant_members (tenant_id integer, user_id text, role text, is_active boolean DEFAULT true);
    CREATE TABLE users (id text PRIMARY KEY, is_suspended boolean DEFAULT false);
  `);
  box.db = drizzle(pg);
});
afterAll(async () => { await pg.close(); });
afterEach(() => { vi.useRealTimers(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  box.report.mockClear();
  await pg.exec(`
    TRUNCATE agent_hosts, tenant_members, users RESTART IDENTITY;
    INSERT INTO users (id) VALUES ('owner'), ('manager'), ('developer'), ('viewer'), ('other');
    INSERT INTO tenant_members (tenant_id, user_id, role)
      SELECT ${TENANT}, id, id FROM users WHERE id <> 'other';
    INSERT INTO tenant_members (tenant_id, user_id, role) VALUES (8, 'other', 'owner');
  `);
  box.reads = 0;
});

/** Connect a host at `minute`, registered by `by`. Answers its id. */
async function connect(by: string | null, minute: number, extra = ''): Promise<number> {
  const { rows } = await pg.query<{ id: number }>(
    `INSERT INTO agent_hosts (tenant_id, registered_by, connected_at) VALUES ($1, $2, timestamp '2026-01-01' + make_interval(mins => $3)) RETURNING id`,
    [TENANT, by, minute],
  );
  if (extra) await pg.exec(`UPDATE agent_hosts SET ${extra} WHERE id = ${rows[0]!.id}`);
  return rows[0]!.id;
}

describe('who may carry a call', () => {
  it("regression: a viewer's host that connected last is not chosen for someone else, but is for the viewer", async () => {
    const managers = await connect('manager', 1);
    const viewers = await connect('viewer', 2);
    expect(await onlineAgentHostId(env, TENANT, 'developer')).toBe(managers);
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBe(viewers);
  });

  it('regression: a call with no person uses a manager-registered host only', async () => {
    await connect('developer', 2);
    expect(await onlineAgentHostId(env, TENANT, null)).toBeNull();
    const owners = await connect('owner', 1);
    __clearL1CacheForTests();
    expect(await onlineAgentHostId(env, TENANT, null)).toBe(owners);
  });

  it('regression: a host with no known registrant is never chosen', async () => {
    await connect(null, 3);
    expect(await onlineAgentHostId(env, TENANT, null)).toBeNull();
    expect(await onlineAgentHostId(env, TENANT, 'owner')).toBeNull();
    expect(await onlyUntrustedHostsOnline(env, TENANT, 'owner')).toBe(true);
  });

  it.each([
    ['was demoted', "UPDATE tenant_members SET role = 'developer' WHERE user_id = 'manager'"],
    ['left the workspace', "UPDATE tenant_members SET is_active = false WHERE user_id = 'manager'"],
    ['is suspended', "UPDATE users SET is_suspended = true WHERE id = 'manager'"],
  ])('regression: the host of a manager who %s stops carrying others\' calls within the TTL', async (_what, change) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const id = await connect('manager', 1);
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBe(id);
    await pg.exec(change);
    vi.setSystemTime(Date.now() + 31_000);
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBeNull();
  });

  it("a manager of another workspace is nobody's manager here", async () => {
    await connect('other', 1);
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBeNull();
  });

  it('regression: however many hosts a member connects, the older manager host is still found', async () => {
    const managers = await connect('manager', 1);
    for (let minute = 2; minute < 40; minute += 1) await connect('viewer', minute);
    expect(await onlineAgentHostId(env, TENANT, 'developer')).toBe(managers);
  });

  it('only a connected, active host counts, and the newest of them wins', async () => {
    await connect('manager', 9, "connected = false");
    await connect('manager', 8, "status = 'inactive'");
    await connect('owner', 1);
    const newest = await connect('manager', 5);
    expect(await onlineAgentHostId(env, TENANT, null)).toBe(newest);
  });
});

describe('the cached answer', () => {
  it('regression: one query serves every caller in the workspace', async () => {
    await connect('manager', 1);
    await connect('viewer', 2);
    for (const caller of ['viewer', 'developer', null]) await onlineAgentHostId(env, TENANT, caller);
    await onlyUntrustedHostsOnline(env, TENANT, 'developer');
    expect(box.reads).toBe(1);
  });

  it('regression: a role change is seen by the next call, not after the TTL', async () => {
    const id = await connect('manager', 1);
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBe(id);
    await pg.exec("UPDATE tenant_members SET role = 'developer' WHERE user_id = 'manager'");
    await membershipChanged(env, TENANT, ['manager'], 'revoke');
    expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBeNull();
  });

  it('a failed read is reported and means "no host"', async () => {
    const db = box.db;
    box.db = { selectDistinctOn: () => { throw new Error('database down'); } };
    try {
      expect(await onlineAgentHostId(env, TENANT, 'viewer')).toBeNull();
      expect(await onlyUntrustedHostsOnline(env, TENANT, 'viewer')).toBe(false);
    } finally { box.db = db; }
    expect(box.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'onlineHosts' }), { env });
  });
});

describe('every host that may be handed work', () => {
  const allowed = (caller: string | null, options?: Parameters<typeof hostIdsAllowedFor>[3]) => hostIdsAllowedFor(box.db as never, TENANT, caller, options);

  it("regression: is the managers' and the caller's own, online and in this workspace", async () => {
    const managers = await connect('manager', 1);
    const viewers = await connect('viewer', 2);
    await connect('developer', 3);
    await connect(null, 4);
    await connect('manager', 5, 'connected = false');
    await connect('manager', 6, "status = 'inactive'");
    await connect('manager', 7, 'tenant_id = 8');
    expect((await allowed('viewer')).sort()).toEqual([managers, viewers]);
    expect(await allowed('owner')).toEqual([managers]);
    expect(await allowed(null)).toEqual([managers]);
    expect(await allowed('viewer', { except: managers })).toEqual([viewers]);
    expect(await allowed('viewer', { limit: 1 })).toHaveLength(1);
  });

  it('regression: a person who left has no host here, not even their own', async () => {
    await connect('viewer', 1);
    await pg.exec("UPDATE tenant_members SET is_active = false WHERE user_id = 'viewer'");
    expect(await allowed('viewer')).toEqual([]);
  });
});

describe('the reason a provider was skipped', () => {
  it('regression: names the provider when hosts are online but none may carry the call', async () => {
    await connect('viewer', 1);
    expect(await untrustedHostReasons(env, TENANT, 'developer', ['kimi-code', 'anthropic'])).toEqual({ kimi: 'host_not_trusted' });
    expect(await untrustedHostReasons(env, TENANT, 'viewer', ['kimi-code'])).toEqual({});
  });

  it('says nothing when no host is online, and reads nothing without such a vendor', async () => {
    expect(await untrustedHostReasons(env, TENANT, 'developer', ['kimi-code'])).toEqual({});
    box.reads = 0;
    expect(await untrustedHostReasons(env, TENANT, 'developer', ['anthropic'])).toEqual({});
    expect(await buildHostEgressForVendors(env, TENANT, 'developer', ['anthropic'])).toBeNull();
    expect(box.reads).toBe(0);
  });
});

it('regression: the transport is built on the host chosen for this caller', async () => {
  const managers = await connect('manager', 1);
  const viewers = await connect('viewer', 2);
  const used: string[] = [];
  const relay = {
    AGENT_HOST_RELAY: {
      idFromName: (name: string) => name,
      get: (name: string) => ({ fetch: async () => { used.push(name); return Response.json({ response: { status: 200, body: 'ok' } }); } }),
    },
  } as unknown as Env;
  for (const caller of ['developer', 'viewer', null]) {
    const send = await buildHostEgressForVendors(relay, TENANT, caller, ['kimi-code']);
    await send!('https://provider.test/v1', { method: 'POST', body: '{}' }, new AbortController().signal);
  }
  expect(used).toEqual([managers, viewers, managers].map(String));
});
