import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { capturingDb } from '../../test/capturedWhere';
import { INDEX_BUILD_WAIT_MS } from '../knowledge/knowledgeIndexPort';
import { recall } from './memoryService';
import type { RecallArmSource } from './recallArms';

describe('recall · concurrent identical questions', () => {
  beforeEach(() => {
    __clearL1CacheForTests();
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: a recall that contains a cold index build at its limit is still shared', async () => {
    const env = { COST_LEVERS_ALL: 'off' } as unknown as Env;
    const load = vi.fn<RecallArmSource['load']>(() => new Promise((resolve) => {
      setTimeout(() => resolve({ vector: [], text: [] }), INDEX_BUILD_WAIT_MS);
    }));
    const { db } = capturingDb([]);
    const answers = Promise.all([1, 2].map(() => recall(env, db, { tenantId: 3 }, 'deploy window', 2, { armSource: { load } })));
    await vi.advanceTimersByTimeAsync(INDEX_BUILD_WAIT_MS + 1_000);
    expect((await answers).map((answer) => answer.ok)).toEqual([true, true]);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
