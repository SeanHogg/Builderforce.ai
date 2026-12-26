/** The key → token exchange records the token it hands out, so the token can be revoked and is accepted. */
import { expect, it, vi } from 'vitest';
import { signJwt } from '../../infrastructure/auth/JwtService';
import { errorHandler } from '../middleware/errorHandler';
import { createAuthRoutes } from './authRoutes';

it('regression: POST /token records the token under its holder and workspace; the answer is unchanged', async () => {
  const token = await signJwt({ sub: 'u1', tid: 7, role: 'developer', jti: 't1' } as never, 'secret');
  const values = vi.fn(async (_row: Record<string, unknown>) => undefined);
  const login = vi.fn(async () => ({ token, expiresIn: 3600, userId: 'u1' }));
  const router = createAuthRoutes({ login } as never, {} as never, { insert: () => ({ values }) } as never);
  router.onError(errorHandler as never);
  const res = await router.request('/token', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ apiKey: 'clu_x', tenantId: 7 }),
  }, {} as never);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ token, expiresIn: 3600 });
  expect(values).toHaveBeenCalledWith(expect.objectContaining({ jti: 't1', userId: 'u1', tenantId: 7, tokenType: 'tenant', sessionId: null }));
});
