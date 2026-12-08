import { describe, expect, it } from 'vitest';
import { firstAccountOnly } from './proxyRoutePlan';
import type { ChatCompletionRequest } from './proxyTypes';

const chain = ['anthropic/claude-a', 'openai/gpt-b', 'moonshot/kimi-c'];
const body = (routingMode?: 'auto' | 'byo_pool') => ({ messages: [], ...(routingMode ? { routingMode } : {}) }) as unknown as ChatCompletionRequest;

describe('firstAccountOnly (PRD 51 D3 at the gateway)', () => {
  it('regression: a byo_pool turn with auto-select off tries only the first account - no rotation', () => {
    expect(firstAccountOnly(chain, body('byo_pool'), { byoNoRotation: true })).toEqual(['anthropic/claude-a']);
  });

  it('a byo_pool turn with auto-select on keeps the whole chain', () => {
    expect(firstAccountOnly(chain, body('byo_pool'), {})).toEqual(chain);
    expect(firstAccountOnly(chain, body('byo_pool'), undefined)).toEqual(chain);
  });

  it('a turn that did not choose the pool is never truncated, even if the flag leaks in', () => {
    expect(firstAccountOnly(chain, body('auto'), { byoNoRotation: true })).toEqual(chain);
    expect(firstAccountOnly(chain, body(), { byoNoRotation: true })).toEqual(chain);
  });

  it('regression: the gate cut is observable (multi-account chain shortened to one)', () => {
    const cut = firstAccountOnly(chain, body('byo_pool'), { byoNoRotation: true });
    expect(chain.length).toBeGreaterThan(cut.length);
  });

  it('an empty chain stays empty', () => {
    expect(firstAccountOnly([], body('byo_pool'), { byoNoRotation: true })).toEqual([]);
  });
});
