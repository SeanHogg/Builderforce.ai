import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../../env';

const mocks = vi.hoisted(() => ({ access: vi.fn() }));
vi.mock('./access', () => ({ accessOrRefusal: mocks.access }));
import { withAccess } from './withAccess';

describe('withAccess', () => {
  beforeEach(() => mocks.access.mockReset());

  const app = (handled: () => void) => {
    const router = new Hono<HonoEnv>();
    router.get('/things/:id', withAccess<'/things/:id'>(async (c, access) => {
      handled();
      return c.json({ id: c.req.param('id'), tenantId: access.tenantId });
    }));
    return router;
  };

  it('regression: a refused caller gets the refusal and the handler never runs', async () => {
    mocks.access.mockResolvedValue(new Response('no', { status: 401 }));
    const handled = vi.fn();
    expect((await app(handled).request('/things/9')).status).toBe(401);
    expect(handled).not.toHaveBeenCalled();
  });

  it('regression: an authenticated caller reaches the handler with its own tenant access', async () => {
    mocks.access.mockResolvedValue({ tenantId: 7 });
    const res = await app(() => {}).request('/things/9');
    expect(await res.json()).toEqual({ id: '9', tenantId: 7 });
  });
});
