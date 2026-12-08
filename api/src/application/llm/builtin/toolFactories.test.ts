import { describe, it, expect, vi, beforeEach } from 'vitest';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';

const resolveSegment = vi.fn(async () => 'seg-1');
const replayRoute = vi.fn(async (..._args: unknown[]) => ({ ok: true }));

vi.mock('../../../infrastructure/auth/segmentResolver', () => ({
  resolveSegment: (...a: unknown[]) => (resolveSegment as (...x: unknown[]) => unknown)(...a),
}));
vi.mock('../builtinToolContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../builtinToolContext')>()),
  replayRoute: (...a: unknown[]) => replayRoute(...a),
}));

import { deleteTool, routeReplayTool, segmentTool } from './toolFactories';
import { obj, S } from '../builtinToolSchema';
import type { BuiltinCtx } from '../builtinToolContext';

const segTable = pgTable('t_seg', { id: text('id').primaryKey(), tenantId: integer('tenant_id').notNull(), segmentId: text('segment_id').notNull() });
const tenantTable = pgTable('t_tenant', { id: text('id').primaryKey(), tenantId: integer('tenant_id').notNull() });

/** A ctx whose `db.delete(t).where(w).returning(c)` resolves to `rows` and records what it was given. */
function makeCtx(rows: Array<{ id: string }>) {
  const calls: { table?: unknown; where?: unknown; returning?: unknown } = {};
  const db = {
    delete: (table: unknown) => {
      calls.table = table;
      return { where: (w: unknown) => { calls.where = w; return { returning: async (c: unknown) => { calls.returning = c; return rows; } }; } };
    },
  };
  return { ctx: { db, tenantId: 7 } as unknown as BuiltinCtx, calls };
}

beforeEach(() => {
  resolveSegment.mockClear();
  replayRoute.mockClear();
});

describe('segmentTool', () => {
  it('passes the resolved segment as the third argument and keeps the row metadata', async () => {
    const run = vi.fn(async (_c: BuiltinCtx, _a: unknown, seg: string) => ({ seg }));
    const row = segmentTool({ tool: 'x.list', mutates: false, description: 'd', parameters: obj({}), run });
    expect(row).toMatchObject({ tool: 'x.list', mutates: false, description: 'd' });
    const ctx = { db: {}, tenantId: 7 } as unknown as BuiltinCtx;
    await expect(row.run(ctx, { a: 1 })).resolves.toEqual({ seg: 'seg-1' });
    expect(resolveSegment).toHaveBeenCalledWith(ctx.db, 7);
    expect(run).toHaveBeenCalledWith(ctx, { a: 1 }, 'seg-1');
  });

  it('regression: the segment is resolved before the body runs, and a resolver failure rejects without running it', async () => {
    const order: string[] = [];
    resolveSegment.mockImplementationOnce(async () => { order.push('resolve'); return 'seg-1'; });
    const row = segmentTool({ tool: 'x.get', mutates: false, description: 'd', parameters: obj({}), run: async () => { order.push('run'); return null; } });
    await row.run({ db: {}, tenantId: 1 } as unknown as BuiltinCtx, {});
    expect(order).toEqual(['resolve', 'run']);

    const body = vi.fn();
    resolveSegment.mockRejectedValueOnce(new Error('no segment'));
    const failing = segmentTool({ tool: 'x.get', mutates: false, description: 'd', parameters: obj({}), run: body });
    await expect(failing.run({ db: {}, tenantId: 1 } as unknown as BuiltinCtx, {})).rejects.toThrow('no segment');
    expect(body).not.toHaveBeenCalled();
  });
});

describe('deleteTool', () => {
  it('builds a mutating row with a single required id parameter', () => {
    const row = deleteTool({ tool: 'x.delete', description: 'Delete x.', table: segTable });
    expect(row).toMatchObject({ tool: 'x.delete', mutates: true, description: 'Delete x.', parameters: obj({ id: S }, ['id']) });
  });

  it('honours a custom idKey in the schema and the lookup', async () => {
    const row = deleteTool({ tool: 'x.delete', description: 'd', table: tenantTable, scope: 'tenant', idKey: 'agentId' });
    expect(row.parameters).toEqual(obj({ agentId: S }, ['agentId']));
    const { ctx } = makeCtx([{ id: 'a1' }]);
    await expect(row.run(ctx, { agentId: 'a1' })).resolves.toEqual({ deleted: 'a1' });
  });

  it('segment scope resolves the segment and returns the id when a row was removed', async () => {
    const row = deleteTool({ tool: 'x.delete', description: 'd', table: segTable });
    const { ctx, calls } = makeCtx([{ id: 'r1' }]);
    await expect(row.run(ctx, { id: 'r1' })).resolves.toEqual({ deleted: 'r1' });
    expect(resolveSegment).toHaveBeenCalledTimes(1);
    expect(calls.table).toBe(segTable);
    expect(calls.where).toBeDefined();
  });

  it('tenant scope never resolves a segment', async () => {
    const row = deleteTool({ tool: 'x.delete', description: 'd', table: tenantTable, scope: 'tenant' });
    const { ctx, calls } = makeCtx([{ id: 'r1' }]);
    await expect(row.run(ctx, { id: 'r1' })).resolves.toEqual({ deleted: 'r1' });
    expect(resolveSegment).not.toHaveBeenCalled();
    expect(calls.table).toBe(tenantTable);
  });

  it('regression: a delete that matches nothing reports { deleted: null }, and the after hook still runs once', async () => {
    const after = vi.fn(async () => undefined);
    const row = deleteTool({ tool: 'x.delete', description: 'd', table: segTable, after });
    const { ctx } = makeCtx([]);
    await expect(row.run(ctx, { id: 'missing' })).resolves.toEqual({ deleted: null });
    expect(after).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledWith(ctx);
  });
});

describe('routeReplayTool', () => {
  const ctx = { db: {}, tenantId: 7 } as unknown as BuiltinCtx;

  it('replays a literal path with no body', async () => {
    const row = routeReplayTool({ tool: 'x.get', mutates: false, description: 'd', parameters: obj({}), method: 'GET', path: '/api/x' });
    expect(row).toMatchObject({ tool: 'x.get', mutates: false });
    await expect(row.run(ctx, {})).resolves.toEqual({ ok: true });
    expect(replayRoute).toHaveBeenCalledWith(ctx, 'GET', '/api/x', undefined);
  });

  it('builds the path from the arguments and the context, and the body from the arguments', async () => {
    const row = routeReplayTool({
      tool: 'x.post', mutates: true, description: 'd', parameters: obj({ id: S }, ['id']),
      method: 'POST', path: (a, c) => `/api/t/${c.tenantId}/x/${String(a.id)}`, body: (a) => ({ id: String(a.id) }),
    });
    await row.run(ctx, { id: 'k' });
    expect(replayRoute).toHaveBeenCalledWith(ctx, 'POST', '/api/t/7/x/k', { id: 'k' });
  });

  it('regression: the row stays synchronous, so a throwing path builder throws at call time and is not turned into a rejection', () => {
    const row = routeReplayTool({
      tool: 'x.bad', mutates: false, description: 'd', parameters: obj({}),
      method: 'GET', path: () => { throw new Error('bad id'); },
    });
    expect(() => row.run(ctx, {})).toThrow('bad id');
    expect(replayRoute).not.toHaveBeenCalled();
  });
});
