/**
 * `proxyForCompletion` threads the credit policy's `autoOnly` and `disablePaidOverflow` to the
 * plan proxy — the seam where "Free never overflows to paid models" is carried out.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const proxyFor = vi.hoisted(() => vi.fn(() => ({ marker: 'proxy' })));
vi.mock('./LlmProxyService', async (orig) => ({
  ...(await orig<typeof import('./LlmProxyService')>()),
  llmProxyForPlan: proxyFor,
}));

import { proxyForCompletion } from './gatewayCompletionProxy';
import type { ChatCompletionRequest } from './LlmProxyService';

const body = { model: 'm', messages: [{ role: 'user', content: 'hi' }] } as ChatCompletionRequest;
const access = (plan: string) => ({ tenantId: 4, effectivePlan: plan, premiumOverride: false }) as never;

beforeEach(() => proxyFor.mockClear());

describe('proxyForCompletion — credit policy routing', () => {
  it('regression: Free never overflows to paid models — autoOnly and the closed overflow reach the proxy', () => {
    proxyForCompletion({} as never, access('free'), body, { disablePaidOverflow: true, autoOnly: true });
    expect(proxyFor).toHaveBeenCalledWith({}, 'free', false, expect.objectContaining({ tenantId: 4, disablePaidOverflow: true, autoOnly: true }));
  });

  it('a funded paid plan passes neither autoOnly nor a closed overflow', () => {
    proxyForCompletion({} as never, access('pro'), body, { disablePaidOverflow: false });
    const opts = (proxyFor.mock.calls[0] as unknown as [unknown, unknown, unknown, Record<string, unknown>])[3];
    expect(opts.disablePaidOverflow).toBe(false);
    expect(opts).not.toHaveProperty('autoOnly');
  });

  it('an agentic tool turn keeps the coding floor AND the Auto restriction together', () => {
    const tools = { ...body, tools: [{ type: 'function', function: { name: 'x' } }] } as ChatCompletionRequest;
    proxyForCompletion({} as never, access('pro'), tools, { disablePaidOverflow: true, autoOnly: true });
    expect(proxyFor).toHaveBeenCalledWith({}, 'pro', false, expect.objectContaining({ codingOnly: true, autoOnly: true, disablePaidOverflow: true }));
  });
});
