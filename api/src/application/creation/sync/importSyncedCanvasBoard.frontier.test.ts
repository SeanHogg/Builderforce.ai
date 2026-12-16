import { beforeEach, describe, expect, it, vi } from 'vitest';
import { boundKey, ctx, dbOf, event, mapping, stores } from '../../sync/importers/__fixtures__/importerHarness';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { importSyncedCanvasBoard } from './importSyncedCanvasBoard';

const access = vi.hoisted(() => ({ resolve: vi.fn(), edit: vi.fn(), report: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: access.resolve,
}));
vi.mock('../boardEditWriter', () => ({ applyBoardEdit: access.edit }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: access.report }));

const BOARD = '11111111-1111-4111-8111-111111111111';
const auth = { tenantId: 7, userId: 'user-1', role: 'member', segmentId: 'seg-1' };
const ports: CanvasSyncPorts = {
  sessionQuota: async () => ({ used: 0, limit: -1, allowed: true, currentPlan: 'free' as never }),
  scheduleSnapshot: () => async () => undefined,
};
const run = (e: ReturnType<typeof event>, opts: { mapping?: ReturnType<typeof mapping> | null; tx?: ReturnType<typeof dbOf> } = {}) =>
  importSyncedCanvasBoard(e, ctx({ auth }), stores(opts.mapping ?? null), opts.tx ?? dbOf(), ports);
const create = (payload: unknown) => event({ entityType: 'canvas-board', operation: 'create', payload });
const update = (payload: unknown, baseVersion = 2) => event({ entityType: 'canvas-board', operation: 'update', payload, baseVersion });
const mapped = (serverVersion: number, title = 'Old') =>
  mapping({ serverId: BOARD, serverVersion, payloadHash: hashSyncPayload({ title, mode: 'chat' }) });
const editor = { role: 'editor', session: { id: BOARD, tenantId: 7, status: 'active', title: 'Old', mode: 'chat', segmentId: 'seg-1' } };

const insertedPreview = (tx: ReturnType<typeof dbOf>) =>
  (tx.calls.find((call) => call.kind === 'insert' && (call.payload as { preview?: unknown } | undefined)?.preview)?.payload as { preview: Record<string, unknown> }).preview;
const updates = (tx: ReturnType<typeof dbOf>) => tx.calls.filter((call) => call.kind === 'update');

beforeEach(() => {
  access.resolve.mockReset().mockResolvedValue(null);
  access.edit.mockReset().mockResolvedValue({ status: 'applied', revision: 4 });
  access.report.mockReset();
});

describe('importSyncedCanvasBoard: the frontier is not part of the board header sync', () => {
  it('regression: a create carrying a frontier key stores no preview frontier, and the field is not in the mapping hash', async () => {
    const tx = dbOf();
    const outcome = await run(create({ title: 'Roadmap', mode: 'work', frontier: 'run' }), { tx });
    expect(outcome).toMatchObject({ status: 'applied', serverId: BOARD, destinationKey: boundKey, payload: { title: 'Roadmap', mode: 'work' } });
    expect((outcome as { payload: object }).payload).toEqual({ title: 'Roadmap', mode: 'work' });
    expect(insertedPreview(tx)).not.toHaveProperty('frontier');
    expect(access.report).not.toHaveBeenCalled();
  });

  it('regression: an update carrying a frontier key writes title and mode only, and hashes the same as one without it', async () => {
    access.resolve.mockResolvedValue(editor);
    const tx = dbOf();
    await run(update({ title: 'New', mode: 'chat', frontier: 'measure' }), { mapping: mapped(2), tx });
    const edit = access.edit.mock.calls[0]![1] as { eventPayload: unknown; sessionSet: Record<string, unknown> };
    expect(edit.sessionSet).toEqual({ title: 'New', mode: 'chat' });
    expect(edit.eventPayload).toEqual({ fields: ['title', 'mode'] });
    expect(updates(tx)).toEqual([]);
  });

  it('regression: an update equal to the mapping except for a frontier key is already applied — the frontier never versions the row', async () => {
    access.resolve.mockResolvedValue(editor);
    const tx = dbOf();
    const outcome = await run(update({ title: 'Old', mode: 'chat', frontier: 'run' }), { mapping: mapped(2), tx });
    expect(outcome).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(access.edit).not.toHaveBeenCalled();
    expect(updates(tx)).toEqual([]);
  });

  it('regression: device B\'s rename keeps its title when device A\'s commit moved the stage', async () => {
    // Device B renamed the board (server version 3). Device A moved the stage: that sends nothing on the
    // board header now — and a header event an older client still sends with only a frontier in it is
    // never applied over B's title.
    access.resolve.mockResolvedValue({ ...editor, session: { ...editor.session, title: 'Renamed by B' } });
    const tx = dbOf();
    const outcome = await run(update({ frontier: 'run' }, 2), { mapping: mapped(3, 'Renamed by B'), tx });
    // Behind B's version it is a conflict; at it, a title-less header is refused. Either way: not applied.
    expect(outcome.status).not.toBe('applied');
    expect(access.edit).not.toHaveBeenCalled();
    expect(updates(tx)).toEqual([]);
  });
});
