// @vitest-environment jsdom
/** The arrangement of a World in a GLB: written, read again as it was, and never more of it than a stored layout could say. */
import { describe, expect, it } from 'vitest';
import { aroundOfficeId, MAX_FURNITURE, WORLD_LAYOUT_MAX } from '@builderforce/creation-canvas-contract';
import { composeRoomPalette, ROOM_TOKENS, type RoomColorRole } from '../../room/roomSeating';
import { openModel, readTwin, readTwinModel } from '../__fixtures__/atOnce';
import { triangleGlb } from '../__fixtures__/modelFiles';
import { readGlb, writeGlb } from '../mesh/glbContainer';
import { gltfJson } from '../mesh/gltfTriangles';
import type { TwinDocument, TwinPiece } from './twinDocument';
import { exportTwin } from './twinExport';
import { readTwinWorld, TWIN_WORLD_MAX, TWIN_WORLD_VERSION, type TwinWorld } from './twinWorld';

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'light');

const world: TwinWorld = {
  version: TWIN_WORLD_VERSION,
  layout: {
    things: { 'town:make': { x: 40.5, z: -12.25, w: 18, d: 14 } },
    scenery: { 'pine:3': { dx: 2, dz: -1.5 }, 'pine:4': { off: true } },
    decor: { 'd-1': { kind: 'path', x: 4, z: 30, turned: true }, 'd-2': { kind: 'lamp', x: 6, z: 30 } },
  },
  stands: { 'hq:main': { x: 0, z: 0, w: 21, d: 21 }, 'town:make': { x: 40.5, z: -12.25, w: 18, d: 14 }, 'kiosk:app': { x: 5, z: 20, w: 2, d: 2 } },
  sessions: [{ id: 's-1', area: { x: -30, y: 20, w: 16, h: 12, hue: 210 } }, { id: 's-2', area: { off: true } }],
  objects: { 'object:plan': { x: -25, z: 25, w: 2.5, d: 2 } },
  names: { 'town:make': 'Make', 's-1': 'Launch', 'object:plan': 'Plan' },
};
const office: TwinDocument = { name: 'HQ', levels: [], layers: [], pieces: [{ id: 'desk-1', kind: 'desk', position: [1, 0, 2], yaw: 0, scale: [1, 1, 1] }], models: [], world };

type Stored = Record<string, unknown>;
function twinIn(data: ArrayBuffer) {
  const { content } = openModel({ data });
  if (content.kind !== 'gltf') throw new Error('not a glTF');
  return readTwin(content.source);
}
/** The file with its arrangement changed by another hand. */
function withWorld(data: ArrayBuffer, change: (world: Stored) => unknown): ArrayBuffer {
  const { json, bin } = readGlb(data)!, document = gltfJson(json)!;
  const [scene] = document.scenes as { extras: { builderforce: { world: unknown } } }[];
  const block = scene!.extras.builderforce;
  block.world = change(block.world as Stored);
  return writeGlb(document, bin!);
}

describe('the arrangement of a World in a GLB', () => {
  it('regression: comes back with the same ids, places, sizes, turns and scenery', async () => {
    const { data } = await exportTwin(office, { palette });
    expect(twinIn(data)).toEqual({ twin: office, warnings: [] });
  });

  it('regression: one a newer version wrote is not read, and the office in the file is', async () => {
    const { data } = await exportTwin(office, { palette });
    const { twin, warnings } = twinIn(withWorld(data, (stored) => ({ ...stored, version: TWIN_WORLD_VERSION + 1 })));
    expect(warnings).toEqual(['newer-world']);
    expect(twin!.world).toBeUndefined();
    expect(twin!.pieces).toEqual(office.pieces);
  });

  it('regression: what is damaged is left out and told of; the rest is read', async () => {
    const { data } = await exportTwin(office, { palette });
    const { twin, warnings } = twinIn(withWorld(data, (stored) => ({
      ...stored, stands: { ...world.stands, 'kiosk:app': { x: 'far', z: 20, w: 2, d: 2 } }, sessions: [...world.sessions, { id: 's-3', area: { x: 1 } }],
    })));
    expect(warnings).toEqual(['damaged-world']);
    expect(Object.keys(twin!.world!.stands)).toEqual(['hq:main', 'town:make']);
    expect(twin!.world!.sessions).toEqual(world.sessions);
    expect(twin!.world!.layout).toEqual(world.layout);
  });

  it('regression: a file whose writer left the code city out says so', async () => {
    const without: TwinDocument = { ...office, world: { ...world, cityLeftOut: true } };
    const { data } = await exportTwin(without, { palette });
    expect(twinIn(data)).toEqual({ twin: without, warnings: [] });
    expect(readTwinWorld({ ...world, cityLeftOut: 'yes' }).world).not.toHaveProperty('cityLeftOut');
  });
});

describe('a large office in a World', () => {
  const { model } = readTwinModel({ data: triangleGlb() }, { id: 'pump', name: 'Pump' });
  const mast = { ...model, id: 'mast', name: 'Mast' };
  const around = Array.from({ length: 15 }, (_, at) => ({ ...model, id: aroundOfficeId(String(at)), name: 'World' }));
  const piece = (id: string, mesh?: string): TwinPiece => ({ id, kind: mesh ? 'model' : 'rug', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...(mesh && { mesh }) });
  const rugs = (count: number) => Array.from({ length: count }, (_, at) => piece(`rug-${at}`));
  const shapes = around.map(({ id }) => piece(id, id)), creations = ['a', 'b', 'c'].map((name) => piece(aroundOfficeId(`file-${name}`), mast.id));
  const back = async (pieces: TwinPiece[]) => {
    const { data } = await exportTwin({ ...office, pieces, models: [model, mast, ...around] }, { palette });
    const { twin } = twinIn(data);
    return { pieces: twin!.pieces.map(({ id }) => id), models: twin!.models.map(({ id }) => id) };
  };
  const ids = (pieces: readonly TwinPiece[]) => pieces.map(({ id }) => id);

  it('regression: keeps all of its pieces, whatever stands around it', async () => {
    const all = [...rugs(390), piece('pump-1', 'pump'), ...shapes, ...creations];
    expect(await back(all)).toEqual({ pieces: ids(all), models: ['pump', 'mast', ...ids(shapes)] });
  });

  it('regression: one with more pieces than an office may have keeps the first of them, and the World all of its own', async () => {
    const own = [piece('pump-1', 'pump'), ...rugs(MAX_FURNITURE + 2)];
    expect((await back([...own, ...shapes, ...creations])).pieces).toEqual(ids([...own.slice(0, MAX_FURNITURE), ...shapes, ...creations]));
  });
});

describe('reading an arrangement', () => {
  it('has none where the file has none, and says so of what is none', () => {
    expect(readTwinWorld(undefined)).toEqual({});
    for (const raw of [null, 7, 'world', [], {}, { version: '1' }]) expect(readTwinWorld(raw)).toEqual({ warning: 'damaged-world' });
  });

  it('regression: holds every list to its limit', () => {
    const many = <Value>(count: number, of: (at: number) => [string, Value]) => Object.fromEntries(Array.from({ length: count }, (_, at) => of(at)));
    const spot = { x: 1, z: 1, w: 2, d: 2 };
    const { world: read, warning } = readTwinWorld({
      version: 1, names: {},
      layout: { things: {}, scenery: {}, decor: many(WORLD_LAYOUT_MAX.decor + 5, (at) => [`d-${at}`, { kind: 'lamp', x: 1, z: 1 }]) },
      stands: many(TWIN_WORLD_MAX.stands + 5, (at) => [`kiosk:${at}`, spot]), objects: many(TWIN_WORLD_MAX.objects + 5, (at) => [`object:${at}`, spot]),
      sessions: Array.from({ length: TWIN_WORLD_MAX.sessions + 5 }, (_, at) => ({ id: `s-${at}`, area: { off: true } })),
    });
    expect(warning).toBe('damaged-world');
    expect(Object.keys(read!.layout.decor)).toHaveLength(WORLD_LAYOUT_MAX.decor);
    expect(Object.keys(read!.stands)).toHaveLength(TWIN_WORLD_MAX.stands);
    expect(Object.keys(read!.objects)).toHaveLength(TWIN_WORLD_MAX.objects);
    expect(read!.sessions).toHaveLength(TWIN_WORLD_MAX.sessions);
  });

  it('keeps a name only for what the arrangement holds, and no longer than one may be', () => {
    const { world: read } = readTwinWorld({ ...world, names: { 's-1': 'L'.repeat(900), 's-9': 'Nobody', 'object:plan': 4 } });
    expect(read!.names).toEqual({ 's-1': 'L'.repeat(TWIN_WORLD_MAX.name) });
  });

  it('reads an object by any id, and a repeated session once', () => {
    const { world: read } = readTwinWorld({ ...world, objects: { 'object:a b/c': { x: 1, z: 2, w: 3, d: 4 } }, sessions: [...world.sessions, world.sessions[0]] });
    expect(read!.objects).toEqual({ 'object:a b/c': { x: 1, z: 2, w: 3, d: 4 } });
    expect(read!.sessions).toEqual(world.sessions);
  });
});
