import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { isPlanLimitRefusal } from '@builderforce/spend-contract';
import { planLimitRefusal, planLimitRefusalResponse } from './planLimitRefusal';
import { aiCreditsExhausted } from '../../application/credits/creditRefusals';

describe('planLimitRefusal', () => {
  it('regression: refusals are 402 with a code, not 429', async () => {
    const app = new Hono();
    app.get('/', (c) => planLimitRefusal(c, aiCreditsExhausted('pro')));
    const res = await app.request('/');
    expect(res.status).toBe(402);
    expect(res.status).not.toBe(429);
    const body = await res.json();
    expect(body).toMatchObject({ error: 'ai_credits_exhausted', code: 'ai_credits_exhausted', plan: 'pro' });
    expect(isPlanLimitRefusal(body)).toBe(true);
  });

  it('error mirrors code so older clients reading `error` still see the code', async () => {
    const res = planLimitRefusalResponse(aiCreditsExhausted('free'));
    const body = await res.json() as { error: string; code: string };
    expect(res.status).toBe(402);
    expect(body.error).toBe(body.code);
  });

  it('carries no prose and offers the doors the plan has', async () => {
    const body = await planLimitRefusalResponse(aiCreditsExhausted('teams')).json() as { actions: string[] };
    expect(body.actions).toEqual(['buy_credits']);
    const free = await planLimitRefusalResponse(aiCreditsExhausted('free')).json() as { actions: string[] };
    expect(free.actions).toEqual(['buy_credits', 'upgrade']);
  });
});
