import { describe, expect, it } from 'vitest';
import { FREE_ATTEMPT_BUDGET, FREE_MODEL_POOL } from '../llm/modelPool';
import { catalogEntry } from '../llm/vendors';
import { guestModelOrder } from './guestModelOrder';
import { guestProxy } from './guestProxy';

const request = {
  messages: [{ role: 'user' as const, content: 'Build a page' }],
  tools: [{ type: 'function', function: { name: 'edit' } }],
  stream: true,
};

describe('guest model routing', () => {
  it('regression: different turns can use more than the first pair without expanding the attempt budget', async () => {
    const first = guestModelOrder(FREE_MODEL_POOL, request, () => 0);
    const next = guestModelOrder(FREE_MODEL_POOL, request, () => 0.99);
    expect(new Set(first)).toEqual(new Set(FREE_MODEL_POOL));
    expect(next[0]).not.toBe(first[0]);
    expect(catalogEntry(next[0]!)?.capabilities).toContain('tools');
    const chain = await guestProxy({ OPENROUTER_API_KEY: 'fixture' }).previewRoute(
      { ...request, excludeModels: first.slice(0, 2) }, { guestTurn: true },
    );
    expect(chain).toHaveLength(FREE_ATTEMPT_BUDGET);
    for (const model of chain) {
      expect(first.slice(0, 2)).not.toContain(model);
      expect(FREE_MODEL_POOL).toContain(model);
    }
  });

  it('regression: a sparse pool retains its last fallback even when all models were excluded', () => {
    const single = FREE_MODEL_POOL.slice(0, 1);
    expect(guestModelOrder(single, { ...request, excludeModels: single }, () => 0)).toEqual(single);
    const pair = FREE_MODEL_POOL.slice(0, 2);
    expect(guestModelOrder(pair, { ...request, excludeModels: single }, () => 0)).toEqual([...pair].reverse());
  });
});
