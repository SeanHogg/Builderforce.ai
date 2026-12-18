/**
 * `saveHandler` refuses a second handler on the same route SHAPE + method (M5): `/a/:id`
 * and `/a/:key` answer exactly the same paths, so allowing both would make which one
 * answers a function of listing order.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ files: new Map<string, string>(), written: [] as string[] }));

vi.mock('../ide/workspaceStore', () => ({
  listWorkspaceFiles: vi.fn(async () => [...store.files.entries()].map(([path, body]) => ({ path, size: body.length }))),
  readWorkspaceFile: vi.fn(async (_b: unknown, _p: number, path: string) => store.files.get(path) ?? null),
  writeWorkspaceFile: vi.fn(async (_b: unknown, _p: number, path: string) => { store.written.push(path); return { ok: true }; }),
  deleteWorkspaceFile: vi.fn(async () => {}),
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: (_env: unknown, _key: string, loader: () => Promise<unknown>) => loader(),
  invalidateCached: vi.fn(async () => {}),
}));

import { saveHandler } from './index';

const doc = (route: string, method = 'GET') => ({ route, method, verify: 'none', steps: [], respond: { kind: 'json', body: {} } });

beforeEach(() => {
  store.files = new Map([['handlers/items-by-id.json', JSON.stringify(doc('/items/:id'))]]);
  store.written = [];
});

describe('saveHandler route-shape collisions', () => {
  it('regression: a handler differing only in its param name is refused (409)', async () => {
    const saved = await saveHandler({} as never, {} as never, 7, 'items-by-key', doc('/items/:key'));
    expect(saved).toMatchObject({ ok: false, status: 409 });
    expect(store.written).toEqual([]);
  });

  it('allows the same shape on another method, a literal route, and re-saving the same handler', async () => {
    expect((await saveHandler({} as never, {} as never, 7, 'items-delete', doc('/items/:key', 'DELETE'))).ok).toBe(true);
    expect((await saveHandler({} as never, {} as never, 7, 'items-new', doc('/items/new'))).ok).toBe(true);
    expect((await saveHandler({} as never, {} as never, 7, 'items-by-id', doc('/items/:itemid'))).ok).toBe(true);
  });
});
