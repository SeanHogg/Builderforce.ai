import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const isActiveTenantMember = vi.fn();
vi.mock('../../application/tenant/tenantRoles', () => ({ isActiveTenantMember: (...a: unknown[]) => isActiveTenantMember(...a) }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({ fake: 'db' }) }));

import { resolveTenantMember } from './adminRouteMember';

function app(precheck?: () => Response | null) {
  const a = new Hono();
  a.get('/u/:userId', async (c) => {
    const target = await resolveTenantMember(c as never, precheck);
    return target instanceof Response ? target : c.json({ tenantId: target.tenantId, userId: target.userId });
  });
  return a;
}

describe('resolveTenantMember', () => {
  beforeEach(() => isActiveTenantMember.mockReset());

  it('400s a missing tenantId before any lookup', async () => {
    const res = await app().request('/u/abc');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'tenantId is required' });
    expect(isActiveTenantMember).not.toHaveBeenCalled();
  });

  it('404s a user who is not an active member', async () => {
    isActiveTenantMember.mockResolvedValue(false);
    const res = await app().request('/u/abc?tenantId=7');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'User is not an active member of this tenant' });
  });

  it('returns the target for an active member', async () => {
    isActiveTenantMember.mockResolvedValue(true);
    const res = await app().request('/u/abc?tenantId=7');
    expect(await res.json()).toEqual({ tenantId: 7, userId: 'abc' });
  });

  it('runs the precheck before the membership lookup', async () => {
    const res = await app(() => new Response('bad', { status: 400 })).request('/u/abc?tenantId=7');
    expect(res.status).toBe(400);
    expect(isActiveTenantMember).not.toHaveBeenCalled();
  });
});
