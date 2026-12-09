/** OpenRouter activity export: pinned to the documented GET /api/v1/activity contract. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => mocks.report(...a) }));

import {
  fetchOpenRouterSpendMillicents, isWithinActivityWindow, OPENROUTER_ACTIVITY_URL, openRouterActivityWindow,
} from './openRouterSpend';
import type { Env } from '../../../env';

const env = { OPENROUTER_MANAGEMENT_KEY: ' mgmt-key ' } as unknown as Env;
const period = { from: new Date('2025-08-24T00:00:00Z'), to: new Date('2025-08-25T00:00:00Z') };

/** The documented example response (OpenRouter API reference, "Get user activity grouped by endpoint"). */
const DOCUMENTED = {
  data: [{
    byok_usage_inference: 0.012, cached_tokens: 10, completion_tokens: 125, date: '2025-08-24',
    endpoint_id: '550e8400-e29b-41d4-a716-446655440000', model: 'openai/gpt-4.1',
    model_permaslug: 'openai/gpt-4.1-2025-04-14', prompt_tokens: 50, provider_name: 'OpenAI',
    reasoning_tokens: 25, requests: 5, usage: 0.015,
  }],
};

const NOW = new Date('2025-08-30T12:00:00Z'); // window = [2025-07-31, 2025-08-30)

beforeEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('activity window', () => {
  it('is the last 30 completed UTC days', () => {
    expect(openRouterActivityWindow(NOW)).toEqual({ from: new Date('2025-07-31T00:00:00Z'), to: new Date('2025-08-30T00:00:00Z') });
  });

  it('regression: a period starting 31 days back is null (reported, no request)', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    const p = { from: new Date('2025-07-30T00:00:00Z'), to: new Date('2025-08-02T00:00:00Z') };
    expect(isWithinActivityWindow(p, NOW)).toBe(false);
    expect(await fetchOpenRouterSpendMillicents(env, p, NOW)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(mocks.report).toHaveBeenCalledTimes(1);
  });

  it('regression: a period including today is null', async () => {
    const p = { from: new Date('2025-08-28T00:00:00Z'), to: new Date('2025-08-31T00:00:00Z') };
    expect(isWithinActivityWindow(p, NOW)).toBe(false);
    expect(await fetchOpenRouterSpendMillicents(env, p, NOW)).toBeNull();
  });

  it('regression: a period fully inside the window is summed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(DOCUMENTED))));
    const p = { from: new Date('2025-07-31T00:00:00Z'), to: new Date('2025-08-30T00:00:00Z') };
    expect(isWithinActivityWindow(p, NOW)).toBe(true);
    expect(await fetchOpenRouterSpendMillicents(env, p, NOW)).toBe(1_500);
  });
});

describe('fetchOpenRouterSpendMillicents', () => {
  it('returns null without a network call when no management key is set', async () => {
    const spy = vi.fn();
    vi.stubGlobal('fetch', spy);
    expect(await fetchOpenRouterSpendMillicents({} as Env, period, NOW)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('sums `usage` (USD) of the documented example into integer millicents, excluding BYOK usage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(DOCUMENTED))));
    expect(await fetchOpenRouterSpendMillicents(env, period, NOW)).toBe(1_500); // $0.015 = 1500 millicents
  });

  it('filters rows to [from, to) by their date and sums across rows', async () => {
    const rows = ['2025-08-23', '2025-08-24', '2025-08-24', '2025-08-25'].map((date) => ({ date, usage: 1 }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: rows }))));
    expect(await fetchOpenRouterSpendMillicents(env, period, NOW)).toBe(200_000);
  });

  it('reports a non-2xx or malformed response as unavailable (null), never zero', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 403 })));
    expect(await fetchOpenRouterSpendMillicents(env, period, NOW)).toBeNull();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
    expect(await fetchOpenRouterSpendMillicents(env, period, NOW)).toBeNull();
    expect(mocks.report).toHaveBeenCalledTimes(2);
  });

  it('regression: pins the documented URL, Bearer management-key header and field names', async () => {
    const spy = vi.fn().mockResolvedValue(new Response(JSON.stringify(DOCUMENTED)));
    vi.stubGlobal('fetch', spy);
    await fetchOpenRouterSpendMillicents(env, period, NOW);
    expect(OPENROUTER_ACTIVITY_URL).toBe('https://openrouter.ai/api/v1/activity');
    expect(spy).toHaveBeenCalledTimes(1); // one request, not one per day
    expect(spy.mock.calls[0]![0]).toBe('https://openrouter.ai/api/v1/activity');
    expect(spy.mock.calls[0]![1]).toEqual({ headers: { Authorization: 'Bearer mgmt-key' } });
  });
});
