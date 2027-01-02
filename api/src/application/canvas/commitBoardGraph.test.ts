import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const armObjectSchedulesFor = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor }));
const worldSessionsChanged = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => undefined));
vi.mock('../creation/worldSessionsVersion', () => ({ worldSessionsChanged }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../creation/creationGraphWriter', () => ({ creationGraphStatements: () => ['graph'] }));

const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('the one board-graph commit executor', () => {
  it('regression: every board writer goes through the one commit executor', () => {
    const allowed = new Set(['application/canvas/commitBoardGraph.ts', 'application/creation/creationGraphWriter.ts']);
    const offenders = sourceFiles(SRC)
      .map((file) => relative(SRC, file).split(sep).join('/'))
      .filter((file) => !allowed.has(file))
      .filter((file) => /creationGraphStatements\s*\(/.test(readFileSync(join(SRC, file), 'utf8')));
    expect(offenders).toEqual([]);
  });

  const write = (objects: Array<{ id: string; content: unknown }>) => ({
    sessionId: 's1', tenantId: 1, objects, connections: [], revision: 2,
    actorType: 'user' as const, actorRef: 'u1', authorUserId: 'u1', eventType: 'canvas.saved', eventPayload: {},
    idempotencyKey: null, viewport: null, snapshotOnConflictDoNothing: true,
  });

  it('commits the batch with its extra statements, then hands the saver and the before/after objects to the arming policy', async () => {
    const { commitBoardGraph } = await import('./commitBoardGraph');
    armObjectSchedulesFor.mockClear();
    const batch = vi.fn(async () => undefined);
    const db = { batch } as unknown as Db;
    const content = { schedule: { enabled: true, everyMinutes: 15 } };
    await commitBoardGraph(db, {} as Env, write([{ id: 'o1', content }]) as never, { before: [{ id: 'o1', content: {} }], previewBefore: { preview: null }, extraStatements: ['presence'] });
    expect(batch).toHaveBeenCalledWith(['graph', 'presence']);
    expect(armObjectSchedulesFor).toHaveBeenCalledWith(db, {}, { sessionId: 's1', tenantId: 1, saverUserId: 'u1', before: [{ id: 'o1', content: {} }], after: [{ id: 'o1', content }] });
  });

  it('regression: the World\'s lists are read again after a commit that changes what stands on the board, and after no other', async () => {
    const { commitBoardGraph } = await import('./commitBoardGraph');
    worldSessionsChanged.mockClear();
    const batch = vi.fn(async () => undefined), env = {} as Env;
    const note = { id: 'o1', kind: 'note', content: { title: 'Plan' }, canvasData: { x: 1, y: 2, w: 300, h: 200 } };
    const save = (preview: unknown) => commitBoardGraph({ batch } as unknown as Db, env, write([note]) as never, { before: [], previewBefore: { preview } });
    await save({ marks: [['note', 1, 2, 300, 200]], markRefs: [] });
    expect(worldSessionsChanged).not.toHaveBeenCalled();
    await save({ marks: [] });
    expect(worldSessionsChanged.mock.calls).toEqual([[env, 1]]);
    batch.mockRejectedValueOnce(new Error('conflict'));
    await expect(save({ marks: [] })).rejects.toThrow('conflict');
    expect(worldSessionsChanged).toHaveBeenCalledTimes(1);
  });

  it('regression: a write with no person behind it reaches the policy with a null saver, and a lost revision race never arms', async () => {
    const { commitBoardGraph } = await import('./commitBoardGraph');
    armObjectSchedulesFor.mockClear();
    await commitBoardGraph({ batch: vi.fn(async () => undefined) } as unknown as Db, {} as Env, { ...write([]), authorUserId: null } as never, { before: [], previewBefore: { preview: null } });
    expect(armObjectSchedulesFor).toHaveBeenCalledWith(expect.anything(), {}, expect.objectContaining({ saverUserId: null }));
    armObjectSchedulesFor.mockClear();
    const lost = vi.fn(async () => { throw new Error('conflict'); });
    await expect(commitBoardGraph({ batch: lost } as unknown as Db, {} as Env, write([]) as never, { before: [], previewBefore: { preview: null } })).rejects.toThrow('conflict');
    expect(armObjectSchedulesFor).not.toHaveBeenCalled();
  });
});
