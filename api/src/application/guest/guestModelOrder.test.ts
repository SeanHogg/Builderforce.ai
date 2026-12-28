import { describe, expect, it } from 'vitest';
import { FREE_ATTEMPT_BUDGET, FREE_MODEL_POOL } from '../llm/modelPool';
import { catalogEntry, vendorForModel } from '../llm/vendors';
import { diversifyGuestRoute, guestModelOrder } from './guestModelOrder';
import { guestProxy } from './guestProxy';

const request = {
  messages: [{ role: 'user' as const, content: 'Build a page' }],
  tools: [{ type: 'function', function: { name: 'edit' } }],
  stream: true,
};

describe('guest model routing', () => {
  it('regression: an individually cooled alternate leaves room for a healthy sibling on that provider', () => {
    const ids = (vendor: string) => FREE_MODEL_POOL.filter(id => vendorForModel(id) === vendor).slice(0, 2);
    const [first, second] = ids('openrouter');
    const [cold, healthy] = ids('cerebras');
    const seed = [first!, second!, cold!, healthy!];
    const route = diversifyGuestRoute(seed, seed.length, new Set([`cerebras/${cold}`]), new Set());
    expect(route.slice(0, 2)).toEqual([first, healthy]);
    expect(new Set(route)).toEqual(new Set(seed));
  });

  it('regression: a shared provider rate limit has an independent tool-capable fallback only when configured', async () => {
    const env = { OPENROUTER_API_KEY: 'fixture' };
    const route = (keys: typeof env & { CEREBRAS_API_KEY?: string }) =>
      guestProxy(keys).previewRoute(request, { guestTurn: true });
    const single = await route(env);
    expect(single.map(vendorForModel)).toEqual(['openrouter', 'openrouter']);
    const independent = await route({ ...env, CEREBRAS_API_KEY: 'fixture' });
    expect(independent).toHaveLength(FREE_ATTEMPT_BUDGET);
    expect(new Set(independent.map(vendorForModel))).toEqual(new Set(['openrouter', 'cerebras']));
    for (const id of independent) expect(catalogEntry(id)?.capabilities).toContain('tools');
  });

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
