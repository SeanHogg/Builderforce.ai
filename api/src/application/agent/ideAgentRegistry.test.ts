/**
 * The `/api/ide/agents*` registry service (moved out of the route module with the routes):
 * publishing drops the cached public listing, the owner lookup answers null for a foreign or
 * missing agent, and an inference log row names the agent's workforce model.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const cache = vi.hoisted(() => ({ invalidated: [] as string[] }));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: async (_env: unknown, key: string) => { cache.invalidated.push(key); },
}));

const { ownedAgentProjectId, publishIdeAgent, recordAgentInference } = await import('./ideAgentRegistry');
const { PUBLIC_LIST_CACHE_KEY } = await import('../workforce/agentDirectory');

beforeEach(() => { cache.invalidated.length = 0; });

describe('ideAgentRegistry', () => {
  it('regression: publishing returns the inserted wire row and drops the cached public listing', async () => {
    const inserted: unknown[] = [];
    const db = {
      insert: () => ({ values: (v: unknown) => { inserted.push(v); return { returning: async () => [{ id: 'A1' }] }; } }),
    } as unknown as Db;
    const row = await publishIdeAgent({} as never, db, { id: 'A1', tenantId: 1, projectId: 2, name: 'Ada', baseModel: 'qwen3' } as never);
    expect(row).toEqual({ id: 'A1' });
    expect(inserted).toHaveLength(1);
    expect(cache.invalidated).toEqual([PUBLIC_LIST_CACHE_KEY]);
  });

  it('regression: the owner lookup is null when the tenant owns no such agent, else its project id as a number', async () => {
    const answering = (rows: unknown[]) => ({
      select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
    }) as unknown as Db;
    expect(await ownedAgentProjectId(answering([]), 1, 'A1')).toBeNull();
    expect(await ownedAgentProjectId(answering([{ projectId: '42' }]), 1, 'A1')).toBe(42);
  });

  it('regression: an inference log row names the workforce model, and carries the error only when given', async () => {
    const rows: Array<Record<string, unknown>> = [];
    const db = { insert: () => ({ values: async (v: Record<string, unknown>) => { rows.push(v); } }) } as unknown as Db;
    await recordAgentInference(db, { id: 'L1', agentId: 'A1', latencyMs: 5, status: 'ok', inferenceMode: 'base' });
    await recordAgentInference(db, { id: 'L2', agentId: 'A1', latencyMs: 6, status: 'error', inferenceMode: 'base', errorMessage: 'boom' });
    expect(rows[0]).toMatchObject({ id: 'L1', modelRef: 'builderforce/workforce-A1', status: 'ok' });
    expect(rows[0]).not.toHaveProperty('errorMessage');
    expect(rows[1]).toMatchObject({ id: 'L2', errorMessage: 'boom', status: 'error' });
  });
});
