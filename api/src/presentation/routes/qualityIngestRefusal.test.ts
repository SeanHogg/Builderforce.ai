import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { isPlanLimitRefusal } from '@builderforce/spend-contract';
import { errorEventsCapRefusal, ingestAnswer } from './qualityIngestRefusal';
import { errorEventsCapReached, realtimeEditorLimitReached } from '../../application/credits/creditRefusals';
import type { IngestResult } from '../../application/quality/ingestEngine';

const capped: IngestResult = {
  accepted: 0, dropped: 3, unmapped: 0, capExceeded: true, ignored: 0,
  refusal: errorEventsCapReached('free', { used: 5_000, limit: 5_000, resetsAt: '2027-01-01T00:00:00.000Z' }),
};

async function answer(result: IngestResult) {
  const app = new Hono();
  app.post('/', (c) => ingestAnswer(c, result));
  const res = await app.request('/', { method: 'POST' });
  return { status: res.status, body: await res.json() as Record<string, unknown> };
}

describe('error-event cap refusal', () => {
  it('regression: a capped batch is a 402 plan-limit refusal with a code, not a 429', async () => {
    const { status, body } = await answer(capped);
    expect(status).toBe(402);
    expect(isPlanLimitRefusal(body)).toBe(true);
    expect(body).toMatchObject({
      code: 'error_events_cap_reached', error: 'error_events_cap_reached', plan: 'free',
      unit: 'events', used: 5_000, limit: 5_000, resetsAt: '2027-01-01T00:00:00.000Z', actions: ['upgrade'],
      // the ingest counts still ride along
      accepted: 0, dropped: 3, capExceeded: true,
    });
    expect(body).not.toHaveProperty('refusal');
  });

  it('answers 202 with the counts when the cap did not refuse', async () => {
    const { status, body } = await answer({ accepted: 2, dropped: 0, unmapped: 0 });
    expect(status).toBe(202);
    expect(body).toEqual({ accepted: 2, dropped: 0, unmapped: 0 });
  });

  it('errorEventsCapRefusal is null for an uncapped result', async () => {
    const app = new Hono();
    app.get('/', (c) => errorEventsCapRefusal(c, { accepted: 1, dropped: 0, unmapped: 0 }) ?? c.text('through'));
    expect(await (await app.request('/')).text()).toBe('through');
  });

  it('Teams has nowhere higher to go, so the wall offers no upgrade', () => {
    expect(errorEventsCapReached('teams', { used: 1, limit: 1, resetsAt: 'x' }).actions).toEqual([]);
  });
});

describe('realtime editor refusal', () => {
  it('regression: the realtime-editor quota is a plan-limit code with the editor counts', () => {
    expect(realtimeEditorLimitReached('pro', { used: 6, limit: 5 })).toEqual({
      code: 'realtime_editor_limit_reached', plan: 'pro', unit: 'editors', used: 6, limit: 5, actions: ['upgrade'],
    });
  });
});
