import { describe, expect, it, vi } from 'vitest';

vi.mock('./proxySeed', () => ({
  composeCompletionSeed: vi.fn(async () => ({
    seed: ['anthropic/claude-a', 'openai/gpt-b'],
    seedHead: ['anthropic/claude-a'],
    cooled: [],
  })),
  loadSeedCooldowns: vi.fn(async () => [new Set<string>(['anthropic/claude-a']), new Set<string>()]),
  // The real chain drops cooled models; the fake does the same.
  buildCandidateChain: vi.fn((_rt: unknown, seed: string[], cooledSet: Set<string>) => seed.filter((m) => !cooledSet.has(m))),
}));

import { byoAutoSeedModels } from './modelPool';
import { composeCompletionSeed } from './proxySeed';
import { planRoute } from './proxyRoutePlan';
import type { ChatCompletionRequest } from './proxyTypes';
import type { ProxyRuntime } from './proxyConfig';

const body = (routingMode: 'auto' | 'byo_pool') => ({ messages: [], routingMode }) as unknown as ChatCompletionRequest;
const rt = {} as ProxyRuntime;

describe('planRoute first-account gate vs cooldown (PRD 51 D3)', () => {
  it('regression: a cooled first account with no rotation never falls through to account B', async () => {
    const plan = await planRoute(rt, body('byo_pool'), undefined, { byoNoRotation: true });
    expect(plan.candidates).toEqual([]);
    expect(plan.fullChainLength).toBe(2); // measured BEFORE cooldown, so the failure can be stamped
  });

  it('with rotation on, the cooled first account is skipped and account B answers', async () => {
    const plan = await planRoute(rt, body('byo_pool'), undefined, {});
    expect(plan.candidates).toEqual(['openai/gpt-b']);
  });

  it('a non-pool turn keeps its cooldown-filtered chain even with the flag set', async () => {
    const plan = await planRoute(rt, body('auto'), undefined, { byoNoRotation: true });
    expect(plan.candidates).toEqual(['openai/gpt-b']);
  });
});

it('orders only selected accounts, including the seed used for all-cooled recovery', async () => {
  const seed = ['direct/xai/grok', 'direct/kimi-code/k3', byoAutoSeedModels(new Set(['anthropic']), { agentic: true })[0]!];
  vi.mocked(composeCompletionSeed).mockResolvedValueOnce({ seed, seedHead: seed, cooled: [] });
  const plan = await planRoute(rt, body('byo_pool'), undefined, { byoVendors: ['anthropic', 'xai'] });
  expect(plan.candidates).toEqual([seed[2], seed[0]]);
  expect(plan.seedHead).toEqual(plan.candidates);
});
