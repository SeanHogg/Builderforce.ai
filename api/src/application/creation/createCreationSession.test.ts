import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';

const created = vi.hoisted(() => ({ inputs: [] as Array<{ title: string; idempotencyKey: string | null; objects: Array<{ id: string; kind: string; content: Record<string, unknown> }> }> }));
vi.mock('./creationGraphWriter', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  newCreationSessionStatements: (_db: unknown, input: never) => { created.inputs.push(input); return [{ statement: { kind: 'session' } }]; },
}));

import { createCreationSession, type CreateCreationSessionInput } from './createCreationSession';

/** Db stub: each `select()` resolves to the next queued row set; `batch` records what it was given (or fails once). */
function makeDb(selects: unknown[][] = [], batchError?: Error) {
  const queue = [...selects];
  const batches: unknown[][] = [];
  let failing = batchError;
  return {
    batches,
    db: {
      select: () => {
        const rows = queue.shift() ?? [];
        const chain: Record<string, unknown> = {};
        for (const m of ['from', 'innerJoin', 'where', 'orderBy', 'limit']) chain[m] = () => chain;
        (chain as { then: unknown }).then = (resolve: (v: unknown[]) => void) => resolve(rows);
        return chain;
      },
      insert: () => ({ values: (v: unknown) => ({ kind: 'insert', v }) }),
      batch: async (s: unknown[]) => {
        if (failing) { const e = failing; failing = undefined; throw e; }
        batches.push(s);
        return [];
      },
    } as any,
  };
}

const allowed = { allowed: true, used: 0, limit: 3, currentPlan: 'free' } as any;
let ids = 0;
const deps = (db: unknown, quota = allowed) => ({ db: db as any, quota: async () => quota, newId: () => `id-${++ids}`, now: () => new Date('2026-12-22T00:00:00Z') });
const input = (over: Partial<CreateCreationSessionInput> = {}): CreateCreationSessionInput => ({
  tenantId: 91, segmentId: null, userId: 'u1', title: 'Untitled session', initialPrompt: '', requestKey: '', ...over,
});

beforeEach(() => { created.inputs = []; ids = 0; });

describe('createCreationSession', () => {
  it('replays the board an idempotency key already made, without asking the quota or writing', async () => {
    const prior = { id: 's-0', title: 'Earlier', revision: 4 };
    const { db, batches } = makeDb([[prior]]);
    const quota = vi.fn();
    const result = await createCreationSession({ db, quota }, input({ requestKey: 'k1' }));
    expect(result).toEqual({ kind: 'replayed', session: prior });
    expect(quota).not.toHaveBeenCalled();
    expect(batches).toHaveLength(0);
  });

  it('stops at the quota gate', async () => {
    const over = { ...allowed, allowed: false };
    const { db, batches } = makeDb();
    expect(await createCreationSession(deps(db, over), input())).toEqual({ kind: 'quota', quota: over });
    expect(batches).toHaveLength(0);
  });

  it('refuses a project that is not the tenant\'s', async () => {
    const { db, batches } = makeDb([[{ id: 7, name: 'Mine' }]]);
    expect(await createCreationSession(deps(db), input({ projectIds: [7, 8] }))).toEqual({ kind: 'projects-missing' });
    expect(batches).toHaveLength(0);
  });

  it('regression: refuses a roomDesign that is not an object before any quota or project read', async () => {
    const { db } = makeDb();
    const quota = vi.fn();
    expect(await createCreationSession({ db, quota }, input({ roomDesign: 'boardroom', projectIds: [7] }))).toEqual({ kind: 'invalid-room' });
    expect(quota).not.toHaveBeenCalled();
  });

  it('regression: a replayed Sell (same key, with a roomDesign) answers the same room card and makes no second board', async () => {
    const prior = { id: 's-0', title: 'HQ room', revision: 1 };
    const { db, batches } = makeDb([[prior], [{ id: 'room-9' }]]);
    const result = await createCreationSession(deps(db), input({ requestKey: 'sale:abc', roomDesign: roomLayoutDesign('kitchen') }));
    expect(result).toEqual({ kind: 'replayed', session: prior, roomObjectId: 'room-9' });
    expect(batches).toHaveLength(0);
    expect(created.inputs).toHaveLength(0);
  });

  it('a replay without a roomDesign does not look for a room card', async () => {
    const prior = { id: 's-0', title: 'Earlier', revision: 1 };
    const { db } = makeDb([[prior], [{ id: 'room-9' }]]);
    expect(await createCreationSession(deps(db), input({ requestKey: 'k' }))).toEqual({ kind: 'replayed', session: prior });
  });

  it('regression: the room card stands beside the chat card, not on it', async () => {
    const { db } = makeDb();
    await createCreationSession(deps(db), input({ initialPrompt: 'hello', roomDesign: roomLayoutDesign('kitchen') }));
    const [chat, room] = created.inputs[0]!.objects as Array<{ canvasData: { x: number; y: number } }>;
    expect(room!.canvasData.x).not.toBe(chat!.canvasData.x);
  });

  it('seeds ONE room card from a roomDesign, read by the contract reader, and names it', async () => {
    const { db, batches } = makeDb();
    const design = roomLayoutDesign('boardroom');
    const result = await createCreationSession(deps(db), input({ title: 'HQ', requestedTitle: 'HQ', roomDesign: design }));
    expect(result.kind).toBe('created');
    const { roomObjectId, session } = result as { roomObjectId: string; session: { id: string } };
    const objects = created.inputs[0]!.objects;
    expect(objects).toEqual([expect.objectContaining({ id: roomObjectId, kind: 'room' })]);
    expect(objects[0]!.content).toMatchObject({ title: 'HQ', roomDesign: canvasRoomDesignFrom(design) });
    expect(session).toEqual({ id: 'id-1', title: 'HQ', revision: 1 });
    expect(batches).toHaveLength(1);
  });

  it('seeds the projects\' cards, the prompt\'s chat card and its timeline row in the same batch', async () => {
    const { db, batches } = makeDb([[{ id: 7, name: 'Mine' }]]);
    const result = await createCreationSession(deps(db), input({ projectIds: [7], initialPrompt: 'build a todo app', requestKey: 'k2' }));
    expect(result).toMatchObject({ kind: 'created' });
    expect(result).not.toHaveProperty('roomObjectId');
    expect(created.inputs[0]!.objects.map((o) => o.kind)).toEqual(['project', 'chat']);
    expect(created.inputs[0]!.idempotencyKey).toBe('k2');
    // session statements + claim + project link + timeline
    expect(batches[0]).toHaveLength(4);
  });

  it('a race on the same key answers the winner\'s board', async () => {
    const winner = { id: 's-w', title: 'Won', revision: 1 };
    const { db } = makeDb([[], [winner]], new Error('duplicate key'));
    expect(await createCreationSession(deps(db), input({ requestKey: 'k3' }))).toEqual({ kind: 'replayed', session: winner });
  });

  it('a failed write with no key to recover by is thrown', async () => {
    const { db } = makeDb([], new Error('db down'));
    await expect(createCreationSession(deps(db), input())).rejects.toThrow('db down');
  });
});
