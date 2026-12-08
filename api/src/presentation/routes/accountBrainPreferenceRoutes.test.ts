import { beforeEach, describe, expect, it, vi } from 'vitest';

const setAccountBrainPreferences = vi.fn();
const getAccountBrainPreferences = vi.fn();
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    c.set('userId', 'u-1');
    await next();
  },
}));
vi.mock('../../application/brain/accountBrainPreferences', () => ({
  getAccountBrainPreferences: (...a: unknown[]) => getAccountBrainPreferences(...a),
  setAccountBrainPreferences: (...a: unknown[]) => setAccountBrainPreferences(...a),
}));

import { Hono } from 'hono';
import { MAX_BRAIN_PREFERENCES_BODY_BYTES, createAccountBrainPreferenceRoutes } from './accountBrainPreferenceRoutes';

const app = new Hono().route('/', createAccountBrainPreferenceRoutes({} as never) as never);
const put = (body: string) => app.request('/', { method: 'PUT', headers: { 'content-type': 'application/json' }, body }, {} as never);

beforeEach(() => {
  setAccountBrainPreferences.mockReset().mockResolvedValue({ effort: 'balanced' });
  getAccountBrainPreferences.mockReset().mockResolvedValue({ effort: 'balanced' });
});

describe('PUT /api/account/brain-preferences body cap (PRD 51 D3)', () => {
  it('saves a normal preference body', async () => {
    const res = await put(JSON.stringify({ autoSelectOnFailover: true, failoverModels: ['or/a'] }));
    expect(res.status).toBe(200);
    expect(setAccountBrainPreferences).toHaveBeenCalledTimes(1);
  });

  it('regression: an oversized body is refused 413 before it is parsed or saved', async () => {
    const huge = JSON.stringify({ failoverModels: Array.from({ length: 20_000 }, (_, i) => `model-${i}`) });
    expect(huge.length).toBeGreaterThan(MAX_BRAIN_PREFERENCES_BODY_BYTES);
    const res = await put(huge);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ code: 'payload_too_large' });
    expect(setAccountBrainPreferences).not.toHaveBeenCalled();
  });

  it('GET is not capped', async () => {
    const res = await app.request('/', { method: 'GET' }, {} as never);
    expect(res.status).toBe(200);
  });
});
