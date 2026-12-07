/** The reconcile-source seam: an unset admin key skips its source, a failed read is unavailable, never zero. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ report: vi.fn() }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: (...a: unknown[]) => mocks.report(...a) }));

import { readVendorSpend, VENDOR_SPEND_SOURCES, type VendorSpendSource } from './vendorSpendSources';
import type { Env } from '../../../env';

const period = { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-07T00:00:00Z') };
const fake = (over: Partial<VendorSpendSource>): VendorSpendSource => ({
  id: 'anthropic', keyEnv: 'ANTHROPIC_ADMIN_KEY', providers: ['anthropic'], fetchSpendMillicents: async () => 1_234, ...over,
});

beforeEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('readVendorSpend', () => {
  it('registers OpenRouter, Anthropic and OpenAI, each behind its own admin key', () => {
    expect(VENDOR_SPEND_SOURCES.map((s) => [s.id, s.keyEnv])).toEqual([
      ['openrouter', 'OPENROUTER_MANAGEMENT_KEY'], ['anthropic', 'ANTHROPIC_ADMIN_KEY'], ['openai', 'OPENAI_ADMIN_KEY'],
    ]);
  });

  it('skips every source whose key is unset, without a network call', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const reads = await readVendorSpend({} as Env, period);
    expect(reads).toEqual([
      { source: 'openrouter', status: 'skipped', keyEnv: 'OPENROUTER_MANAGEMENT_KEY' },
      { source: 'anthropic', status: 'skipped', keyEnv: 'ANTHROPIC_ADMIN_KEY' },
      { source: 'openai', status: 'skipped', keyEnv: 'OPENAI_ADMIN_KEY' },
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads a configured source and reports a failed one as unavailable (not zero)', async () => {
    const env = { ANTHROPIC_ADMIN_KEY: 'a', OPENAI_ADMIN_KEY: 'o' } as unknown as Env;
    const reads = await readVendorSpend(env, period, [
      fake({}),
      fake({ id: 'openai', keyEnv: 'OPENAI_ADMIN_KEY', fetchSpendMillicents: async () => { throw new Error('401'); } }),
    ]);
    expect(reads[0]).toEqual({ source: 'anthropic', status: 'read', vendorMillicents: 1_234, providers: ['anthropic'] });
    expect(reads[1]).toEqual({ source: 'openai', status: 'unavailable' });
    expect(mocks.report).toHaveBeenCalledTimes(1);
  });

  it('sums the Anthropic cost export across pages (amount is in cents)', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ amount: '150.5' }], has_more: true, next_page: 'p2' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ amount: '49.5' }], has_more: false })));
    vi.stubGlobal('fetch', fetchSpy);
    const reads = await readVendorSpend({ ANTHROPIC_ADMIN_KEY: 'k' } as unknown as Env, period, [VENDOR_SPEND_SOURCES[1]!]);
    expect(reads[0]).toMatchObject({ status: 'read', vendorMillicents: 200_000 });
    expect(String(fetchSpy.mock.calls[1]![0])).toContain('page=p2');
  });

  it('sums the OpenAI costs buckets (amount.value is in USD)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ results: [{ amount: { value: 1.25 } }] }, { results: [{ amount: { value: 0.75 } }] }], has_more: false,
    }))));
    const reads = await readVendorSpend({ OPENAI_ADMIN_KEY: 'k' } as unknown as Env, period, [VENDOR_SPEND_SOURCES[2]!]);
    expect(reads[0]).toMatchObject({ status: 'read', vendorMillicents: 200_000 });
  });
});
