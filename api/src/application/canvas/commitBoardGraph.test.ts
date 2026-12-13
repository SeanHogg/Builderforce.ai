import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const armSessionSchedule = vi.hoisted(() => vi.fn(async () => ({ armed: true, nextRunAt: null })));
vi.mock('../schedule/armSessionSchedule', () => ({ armSessionSchedule }));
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

  it('commits the batch with its extra statements, then arms when an object schedule appeared', async () => {
    const { commitBoardGraph } = await import('./commitBoardGraph');
    armSessionSchedule.mockClear();
    const batch = vi.fn(async () => undefined);
    await commitBoardGraph(
      { batch } as unknown as Db, {} as Env,
      write([{ id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } }]) as never,
      { before: [{ id: 'o1', content: {} }], extraStatements: ['presence'] },
    );
    expect(batch).toHaveBeenCalledWith(['graph', 'presence']);
    expect(armSessionSchedule).toHaveBeenCalledWith({}, 's1');
  });

  it('does not arm when no schedule changed, and does not arm when the batch loses the revision race', async () => {
    const { commitBoardGraph } = await import('./commitBoardGraph');
    armSessionSchedule.mockClear();
    await commitBoardGraph({ batch: vi.fn(async () => undefined) } as unknown as Db, {} as Env, write([{ id: 'o1', content: { title: 'x' } }]) as never, { before: [{ id: 'o1', content: { title: 'y' } }] });
    expect(armSessionSchedule).not.toHaveBeenCalled();
    const lost = vi.fn(async () => { throw new Error('conflict'); });
    await expect(commitBoardGraph({ batch: lost } as unknown as Db, {} as Env, write([{ id: 'o1', content: { schedule: { enabled: true, everyMinutes: 15 } } }]) as never, { before: [] })).rejects.toThrow('conflict');
    expect(armSessionSchedule).not.toHaveBeenCalled();
  });
});
