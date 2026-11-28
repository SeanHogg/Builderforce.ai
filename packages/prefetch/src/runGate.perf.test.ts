import { describe, expect, it } from 'vitest';
import { defineRegistry } from './registry';
import { runGate } from './runGate';
import type { GatePorts, LogprobPort, PrefetchPort } from './types';

const registry = defineRegistry([{
  id: 'symbols.lookup', kind: 'answer', sideEffect: 'read', surfaces: ['vscode'],
  examples: ['find duplicate code'], budgetMs: 100, labelKey: 'prefetch.action.symbols.lookup',
}]);

async function sample(logprob?: LogprobPort): Promise<number[]> {
  const ports: GatePorts = { surface: 'vscode', ...(logprob ? { logprob } : {}) };
  const port: PrefetchPort = { ports, registry, executors: {} };
  const measure = async (): Promise<number> => {
    const start = performance.now();
    const result = await runGate('find duplicate things', port, { adopt: async () => false });
    const ms = performance.now() - start;
    expect(result?.decision.tiersRun.includes(3)).toBe(!!logprob);
    return ms;
  };
  for (let i = 0; i < 5; i++) await measure();
  const samples = [];
  for (let i = 0; i < 40; i++) samples.push(await measure());
  return samples.sort((a, b) => a - b);
}

describe('PreFetch gate timings', () => {
  it('measures both paths with a repeatable tier-3 port', async () => {
    const skipped = await sample();
    const consulted = await sample({
      warm: () => true,
      logprobs: async () => ({ 'symbols.lookup': -3, 'needs-llm': -0.1 }),
    });
    const skipP50Ms = skipped[19]!, tier3P95Ms = consulted[37]!;
    console.info({ skipP50Ms, tier3P95Ms, samplesPerPath: skipped.length, tier3: 'fixture' });
    expect(skipP50Ms).toBeLessThanOrEqual(30);
    expect(tier3P95Ms).toBeLessThanOrEqual(300);
  });
});
