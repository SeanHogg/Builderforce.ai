import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { CreationGraphWrite, GraphObjectInput } from './creationGraphWriter';

const written = vi.hoisted(() => ({ objects: [] as unknown[] }));
vi.mock('./creationGraphWriter', () => ({
  creationGraphStatements: (_db: unknown, write: { objects: unknown[] }) => { written.objects = write.objects; return []; },
}));
vi.mock('../schedule/armObjectSchedules', () => ({ armObjectSchedulesFor: async () => undefined }));

import { declareRoomSupport } from '@builderforce/creation-canvas-contract';
import { commitBoardGraph } from '../canvas/commitBoardGraph';
import { ROOM_KEPT_CODE, keepStoredRooms } from './storedRoomGuard';

const building = { schemaVersion: 3, layout: 'custom', levels: [{ id: 'up' }], furniture: [] };
const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };
const before = [{ id: 'room', content: { title: 'HQ', roomDesign: building } }, { id: 'note', content: { title: 'Old' } }];
const room: GraphObjectInput = { id: 'room', kind: 'room', canvasData: { x: 9 }, content: { title: 'Renamed', roomDesign: flat } };
const note: GraphObjectInput = { id: 'note', kind: 'note', content: { title: 'Edited' } };

const commit = (objects: GraphObjectInput[]) => commitBoardGraph(
  { batch: async () => undefined } as unknown as Db,
  {} as Env,
  { sessionId: 's', tenantId: 1, objects, connections: [] } as unknown as CreationGraphWrite,
  { before, previewBefore: { preview: null } },
);

beforeEach(() => { written.objects = []; });

describe('a whole-graph write over a version 3 room', () => {
  it('regression: an old client writing version 2 keeps the room, saves its other edits and is told', async () => {
    const { refused } = await commit([room, note]);
    expect(written.objects).toEqual([{ ...room, content: { title: 'Renamed', roomDesign: building } }, note]);
    expect(refused).toEqual([expect.objectContaining({ objectId: 'room', code: ROOM_KEPT_CODE })]);
  });

  it('regression: a client that declares version 3 may lower the room, and the declaration is not stored', async () => {
    const { refused } = await commit([declareRoomSupport(room), note]);
    expect(written.objects).toEqual([room, note]);
    expect(refused).toEqual([]);
  });

  it('regression: the caller\'s own guard answer is written as it is, without reading the board again', async () => {
    const kept = keepStoredRooms(before, [room, note]);
    // A database that can only run the batch: any read throws.
    const { refused } = await commitBoardGraph(
      { batch: async () => undefined } as unknown as Db, {} as Env,
      { sessionId: 's', tenantId: 1, objects: [room, note], connections: [] } as unknown as CreationGraphWrite, { before, kept, previewBefore: { preview: null } },
    );
    expect(written.objects).toEqual(kept.objects);
    expect(refused).toEqual(kept.refused);
  });

  it('regression: an app is told to update, and an agent or integration that a person must do it', () => {
    expect(keepStoredRooms(before, [room]).refused[0]!.error).toMatch(/Update to change it/);
    const told = keepStoredRooms(before, [room], 'automation').refused[0]!.error;
    expect(told).toMatch(/A person must change its structure in the office designer/);
    expect(told).not.toMatch(/Update/);
  });

  it('a client may still take the room off the board', async () => {
    expect(await commit([note])).toEqual({ refused: [] });
    expect(written.objects).toEqual([note]);
  });
});
