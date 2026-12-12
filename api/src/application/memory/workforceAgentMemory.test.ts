import { beforeEach, describe, expect, it, vi } from 'vitest';

const recall = vi.fn();
const remember = vi.fn();
const listGovernedMemories = vi.fn();
const deleteAgentMemoryFact = vi.fn();
const bumpCacheVersion = vi.fn();
vi.mock('./memoryService', () => ({
  recall: (...a: unknown[]) => recall(...a),
  remember: (...a: unknown[]) => remember(...a),
  listGovernedMemories: (...a: unknown[]) => listGovernedMemories(...a),
}));
vi.mock('./agentMemoryFacts', () => ({ deleteAgentMemoryFact: (...a: unknown[]) => deleteAgentMemoryFact(...a) }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({ bumpCacheVersion: (...a: unknown[]) => bumpCacheVersion(...a) }));

import { workforceAgentRef } from '../../domain/memory/workforceAgentRef';
import { workforceAgentMemory } from './workforceAgentMemory';

const env = {} as never;
const db = {} as never;
const who = { scope: 'proj-1', agentId: 'writer' };
const ref = workforceAgentRef('proj-1', 'writer');
const memory = () => workforceAgentMemory(env, db, 7);

beforeEach(() => {
  recall.mockReset();
  remember.mockReset().mockResolvedValue({ ok: true, key: 'k' });
  listGovernedMemories.mockReset().mockResolvedValue([]);
  deleteAgentMemoryFact.mockReset().mockResolvedValue(true);
  bumpCacheVersion.mockReset().mockResolvedValue(undefined);
});

describe('workforceAgentMemory', () => {
  it('regression: recall reads the qualified agent ref and returns only the agent\'s own scope', async () => {
    recall.mockResolvedValue({ ok: true, entries: [{ key: 'own', content: 'mine', scope: 'agent' }, { key: 'shared', content: 'ws', scope: 'tenant' }] });
    const entries = await memory().recall(who, 'pricing', 3);
    expect(recall).toHaveBeenCalledWith(env, db, { tenantId: 7, agentId: ref }, 'pricing', 3);
    expect(entries).toEqual([{ id: 'own', title: 'own', body: 'mine' }]);
  });

  it('throws when recall fails, so the route reports it', async () => {
    recall.mockResolvedValue({ ok: false, error: 'db down' });
    await expect(memory().recall(who, 'q')).rejects.toThrow('db down');
  });

  it('remembers in the agent scope under the qualified ref, keyed by the title', async () => {
    const stored = await memory().remember(who, { title: ' Tone ', body: 'warm', kind: 'note' });
    expect(stored).toEqual({ id: 'Tone' });
    expect(remember).toHaveBeenCalledWith(env, db, { tenantId: 7, agentId: ref, origin: 'agent' }, expect.objectContaining({ key: 'Tone', content: 'warm', scope: 'agent', tags: ['note'] }));
  });

  it('throws when the write is refused', async () => {
    remember.mockResolvedValue({ ok: false, error: 'rejected' });
    await expect(memory().remember(who, { title: 't', body: 'b' })).rejects.toThrow('rejected');
  });

  it('lists only the agent scope rows', async () => {
    listGovernedMemories.mockResolvedValue([{ key: 'a', content: 'x', scope: 'agent' }, { key: 'b', content: 'y', scope: 'tenant' }]);
    expect(await memory().list(who, 10)).toEqual([{ id: 'a', title: 'a', body: 'x' }]);
    expect(listGovernedMemories).toHaveBeenCalledWith(env, db, { tenantId: 7, agentId: ref }, { limit: 10 });
  });

  it('forgets only the agent\'s own row and invalidates the cached reads', async () => {
    expect(await memory().forget(who, 'Tone')).toBe(true);
    expect(deleteAgentMemoryFact).toHaveBeenCalledWith(db, 7, { kind: 'agent', id: 0, ref }, 'Tone');
    expect(bumpCacheVersion).toHaveBeenCalledWith(env, 'mem:ver:7');
  });

  it('does not invalidate when nothing was forgotten', async () => {
    deleteAgentMemoryFact.mockResolvedValue(false);
    expect(await memory().forget(who, 'gone')).toBe(false);
    expect(bumpCacheVersion).not.toHaveBeenCalled();
  });
});
