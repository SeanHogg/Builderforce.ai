import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { storageCapReachedError } from '../../../domain/tenant/planLimitError';
import { ctx, dbOf, event, mapping, stores } from '../../sync/importers/__fixtures__/importerHarness';
import { importSyncedCanvasMedia } from './importSyncedCanvasMedia';

const seams = vi.hoisted(() => ({ resolve: vi.fn(), storage: vi.fn() }));
vi.mock('../sessionAccess', async (original) => ({
  ...(await original<typeof import('../sessionAccess')>()),
  resolveSessionAccess: seams.resolve,
}));
vi.mock('../../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: seams.storage }));

const BOARD = '22222222-2222-4222-8222-222222222222';
const OBJECT = '33333333-3333-4333-8333-333333333333';
const MEDIA = '11111111-1111-4111-8111-111111111111';
const session = (role: string, status = 'active') => ({ role, session: { id: BOARD, tenantId: 7, status } });
const manifest = (extra: Record<string, unknown> = {}) => ({
  boardId: BOARD, objectId: OBJECT, mimeType: 'image/png', bytes: 2048, sha256: 'A'.repeat(64), name: 'logo.png', status: 'local', ...extra,
});
const normalised = (extra: Record<string, unknown> = {}) => ({ ...manifest(), sha256: 'a'.repeat(64), storageKey: null, ...extra });
const op = (operation: 'create' | 'update' | 'delete', body: unknown = manifest()) =>
  event({ entityType: 'canvas-media', operation, payload: body, baseVersion: operation === 'create' ? undefined : 1 });
const run = (e: ReturnType<typeof event>, found: ReturnType<typeof mapping> | null = null) =>
  importSyncedCanvasMedia(e, ctx(), stores(found), dbOf());
const mapped = (body: unknown) => mapping({ serverId: MEDIA, serverVersion: 1, payloadHash: hashSyncPayload(body) });

beforeEach(() => {
  seams.resolve.mockReset().mockResolvedValue(session('editor'));
  seams.storage.mockReset().mockResolvedValue(undefined);
});

describe('importSyncedCanvasMedia — the workspace\'s storage cap and the manifest\'s fields', () => {
  const INVALID = { status: 'rejected', detail: 'canvas_media_invalid' };
  const atCap = () => seams.storage.mockRejectedValue(storageCapReachedError({ usedBytes: 5, capBytes: 5, plan: 'free' }));

  it('regression: a create and a changed manifest are held at the storage cap', async () => {
    atCap();
    const held = { status: 'rejected', detail: 'storage_cap_reached' };
    expect(await run(op('create'))).toEqual(held);
    expect(await run(op('update', manifest({ name: 'v2.png' })), mapped(normalised()))).toEqual(held);
    expect(seams.storage.mock.calls.map((call) => call[1])).toEqual([7, 7]);
  });

  it('acknowledges an unchanged manifest and a delete at the cap', async () => {
    atCap();
    expect(await run(op('update'), mapped(normalised()))).toMatchObject({ status: 'applied', serverVersion: 1 });
    expect(await run(op('delete', { boardId: BOARD }), mapped(normalised()))).toMatchObject({ status: 'applied', serverVersion: 2 });
  });

  it('regression: takes the manifest\'s own fields only, within a size bound', async () => {
    expect(await run(op('create', manifest({ note: 'x' })))).toEqual(INVALID);
    expect(await run(op('update', manifest({ note: 'x' })), mapped(normalised()))).toEqual(INVALID);
    expect(await run(op('create', manifest({ nextAttemptAt: 'x'.repeat(9_000) })))).toEqual(INVALID);
  });

  it('accepts a device\'s upload bookkeeping and does not keep it', async () => {
    const outcome = await run(op('create', manifest({ attempts: 1, nextAttemptAt: '2026-01-01T00:00:00.000Z' })));
    expect(outcome).toMatchObject({ status: 'applied' });
    expect((outcome as { payload: unknown }).payload).toEqual(normalised());
  });

  it('accepts the longest name and storage key a manifest may have', async () => {
    const longest = manifest({ name: '\u0001"'.repeat(127), status: 'uploaded', storageKey: '"'.repeat(512) });
    expect(await run(op('create', longest))).toMatchObject({ status: 'applied' });
  });
});

/**
 * A manifest exactly as the web client sends it once the bytes are uploaded. The same literal is held to
 * the client's own code by `mediaUploadQueue.test.ts` (frontend, "sends the manifest the server reads"):
 * media is added to a board, so no object is named, and a recorded clip's type carries its codecs.
 */
const SENT_BY_CLIENT = {
  boardId: BOARD, mimeType: 'video/webm;codecs=vp9', bytes: 3, sha256: 'a'.repeat(64), name: 'take.webm',
  status: 'uploaded', storageKey: '7/private/media/take.webm',
};
/** What is kept of it, in the canonical field order the comparison hashes. */
const { boardId: sentBoardId, ...sentFields } = SENT_BY_CLIENT;
const KEPT = { boardId: sentBoardId, objectId: null, ...sentFields, mimeType: 'video/webm' };

describe('importSyncedCanvasMedia — the manifest the web client sends', () => {
  it('regression: is accepted without an object and with MIME parameters', async () => {
    const outcome = await run(op('create', SENT_BY_CLIENT));
    expect(outcome).toMatchObject({ status: 'applied', serverVersion: 1 });
    expect((outcome as { payload: unknown }).payload).toEqual(KEPT);
  });

  it('is unchanged when it is sent again, spelled either way', async () => {
    for (const again of [SENT_BY_CLIENT, { ...SENT_BY_CLIENT, objectId: null }, { ...SENT_BY_CLIENT, mimeType: 'Video/WebM; codecs="vp9,opus"' }]) {
      expect(await run(op('create', again), mapped(KEPT))).toMatchObject({ status: 'applied', serverVersion: 1 });
      expect(await run(op('update', again), mapped(KEPT))).toMatchObject({ status: 'applied', serverVersion: 1 });
    }
  });

  it.each(['nope', '', 0, false, {}])('refuses the malformed object id %j', async (objectId) => {
    expect(await run(op('create', { ...SENT_BY_CLIENT, objectId }))).toEqual({ status: 'rejected', detail: 'canvas_media_invalid' });
  });

  it.each([';codecs=vp9', 'video;codecs=vp9', 'video/;codecs=vp9'])('refuses the MIME type %j', async (mimeType) => {
    expect(await run(op('create', { ...SENT_BY_CLIENT, mimeType }))).toEqual({ status: 'rejected', detail: 'canvas_media_invalid' });
  });
});

describe('importSyncedCanvasMedia', () => {
  it('accepts a well-formed manifest as an editor — it writes no row, the push persists the mapping and projection', async () => {
    const dbCalls = dbOf();
    const outcome = await importSyncedCanvasMedia(op('create'), ctx(), stores(null), dbCalls);
    expect(outcome).toMatchObject({ status: 'applied', serverId: MEDIA, serverVersion: 1, payload: normalised() });
    expect(dbCalls.calls.filter((c) => c.kind === 'insert' || c.kind === 'update')).toEqual([]);
  });

  it('refuses a viewer, holds for a board that has not landed', async () => {
    seams.resolve.mockResolvedValue(session('viewer'));
    expect(await run(op('create'))).toEqual({ status: 'rejected', detail: 'canvas_board_forbidden' });
    seams.resolve.mockResolvedValue(null);
    expect(await run(op('create'))).toEqual({ status: 'pending', detail: 'canvas_board_pending' });
  });

  it('rejects malformed manifests', async () => {
    const bad = [
      manifest({ mimeType: 'not a mime' }),
      manifest({ bytes: -1 }),
      manifest({ bytes: 201 * 1024 * 1024 }),
      manifest({ sha256: 'xyz' }),
      manifest({ status: 'teleported' }),
      manifest({ name: '' }),
      manifest({ objectId: 'nope' }),
      manifest({ status: 'uploaded' }),
      manifest({ status: 'uploaded', storageKey: '../other-tenant/file' }),
    ];
    for (const body of bad) expect(await run(op('create', body))).toEqual({ status: 'rejected', detail: 'canvas_media_invalid' });
  });

  it('requires the storage key of an uploaded manifest and bumps the version on the upload transition', async () => {
    const uploaded = manifest({ status: 'uploaded', storageKey: 'tenants/7/boards/b/logo.png' });
    expect(await run(op('update', uploaded), mapped(normalised()))).toMatchObject({
      status: 'applied', serverVersion: 2, payload: expect.objectContaining({ status: 'uploaded', storageKey: 'tenants/7/boards/b/logo.png' }),
    });
  });

  it('answers a replay from its mapping, and a different manifest under the same id as a conflict', async () => {
    expect(await run(op('create'), mapped(normalised()))).toMatchObject({ status: 'applied', serverVersion: 1 });
    expect(await run(op('create', manifest({ bytes: 5 })), mapped(normalised()))).toMatchObject({ status: 'conflict' });
  });

  it('deletes a manifest only when the caller may write the board it is stored on', async () => {
    expect(await run(op('delete', { boardId: BOARD }), mapped(normalised()))).toMatchObject({ status: 'applied', serverVersion: 2 });
    expect(await run(op('delete', null), mapped(normalised()))).toMatchObject({ status: 'applied', serverVersion: 2 });
    seams.resolve.mockResolvedValue(session('viewer'));
    expect(await run(op('delete', { boardId: BOARD }), mapped(normalised()))).toEqual({ status: 'rejected', detail: 'canvas_board_forbidden' });
  });
});
