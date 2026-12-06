import { beforeEach, describe, expect, it, vi } from 'vitest';

const trigger = vi.hoisted(() => ({
  triggerOperation: vi.fn(async () => undefined),
  triggerOperationFromScope: vi.fn(async () => undefined),
}));
vi.mock('../operations/triggerOperation', () => trigger);

import { flushPendingHitCounters } from './hitCounters';

beforeEach(() => Object.values(trigger).forEach((fn) => fn.mockClear()));

describe('flushPendingHitCounters', () => {
  it('regression: a dashboard read with an env lazily starts the hit-counters operation', async () => {
    const env = { NEON_DATABASE_URL: 'x' } as never;
    await flushPendingHitCounters(env);
    expect(trigger.triggerOperation).toHaveBeenCalledWith(env, undefined, 'hit-counters', 'lazy');
  });

  it('regression: a read that carries no env takes it from the request scope', async () => {
    await flushPendingHitCounters();
    expect(trigger.triggerOperationFromScope).toHaveBeenCalledWith('hit-counters');
  });
});
