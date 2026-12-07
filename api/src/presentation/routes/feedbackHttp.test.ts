import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { isPlanLimitRefusal } from '@builderforce/spend-contract';
import type { HonoEnv } from '../../env';
import { feedbackSubmissionsCapReached } from '../../application/credits/creditRefusals';
import { respondToFeedbackSubmit, type FeedbackSubmitOutcome } from './feedbackHttp';

async function answer(result: FeedbackSubmitOutcome) {
  const app = new Hono<HonoEnv>();
  app.post('/', (c) => respondToFeedbackSubmit(c, result));
  const res = await app.request('/', { method: 'POST' });
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}

describe('feedback submit refusals', () => {
  it('regression: the monthly plan quota is a 402 plan-limit refusal with a code, not a 429', async () => {
    const refusal = feedbackSubmissionsCapReached('free', { used: 200, limit: 200, resetsAt: '2027-01-01T00:00:00.000Z' });
    const { status, body } = await answer({ quotaExceeded: true, effectivePlan: 'free' as never, used: 200, limit: 200, refusal });
    expect(status).toBe(402);
    expect(isPlanLimitRefusal(body)).toBe(true);
    expect(body).toMatchObject({
      code: 'feedback_submissions_cap_reached', plan: 'free', used: 200, limit: 200,
      resetsAt: '2027-01-01T00:00:00.000Z', actions: ['upgrade'], quotaExceeded: true,
    });
  });

  it("keeps the collector's abuse ceiling a 429: it is a true rate limit", async () => {
    const { status, body } = await answer({ rateLimited: true });
    expect(status).toBe(429);
    expect(body).toMatchObject({ rateLimited: true });
  });
});
