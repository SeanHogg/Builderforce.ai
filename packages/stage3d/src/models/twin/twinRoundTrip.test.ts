// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { canvasRoomDesignFrom, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { composeRoomPalette, ROOM_TOKENS, type RoomColorRole } from '../../room/roomSeating';
import { pngBytes, stlFile } from '../__fixtures__/modelFiles';
import { importModel, readTwinModel } from '../importModel';
import { readGlb, writeGlb } from '../mesh/glbContainer';
import type { GltfObject } from '../mesh/gltfDocument';
import { gltfJson } from '../mesh/gltfTriangles';
import { openModel } from '../openModel';
import type { TwinDocument, TwinPiece } from './twinDocument';
import { exportTwin } from './twinExport';
import { defaultTwinMaterial, type TwinModel } from './twinModel';
import { readTwin } from './twinRead';
import { roomDesignOfTwin, twinOfRoomDesign } from './twinRoom';

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'light');

const piece = (id: string, extra: Partial<TwinPiece> = {}): TwinPiece => ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });

/** A model of two parts sharing one mesh, with everything a material holds; its picture is optional, as jsdom cannot load one. */
const lamp = (pictured: boolean): TwinModel => ({
  id: 'lamp-model', name: 'Lamp', size: [1, 2, 0.5],
  nodes: [
    { name: 'Lamp', parent: null, position: [-0.5, 0, -0.25], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    { name: 'Foot', parent: 0, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1], mesh: 0 },
    { name: 'Shade', parent: 0, position: [0, 1, 0], rotation: [0, 1, 0, 0], scale: [0.5, 0.5, 0.5], mesh: 0 },
  ],
  meshes: [{
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0.5]), normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2]), material: 0,
  }],
  materials: [{
    ...defaultTwinMaterial(), name: 'Brass', color: [0.5, 0.25, 0.125, 0.75], metalness: 0.9, roughness: 0.3, emissive: [0, 0.5, 0], doubleSided: true,
    alpha: 'MASK', alphaCutoff: 0.25, textures: pictured ? { color: { image: 0, wrap: [33_071, 33_071] }, normal: { image: 0, strength: 0.5 } } : {},
  }],
  images: pictured ? [{ mimeType: 'image/png', bytes: pngBytes(8, 8) }] : [],
});

const office = (pictured = false): TwinDocument => ({
  name: 'Head office',
  room: { layout: 'custom', floor: { width: 12, depth: 10, color: '#aabbcc' }, wall: { height: 3 }, sky: '#88aaff' },
  levels: [{ id: 'cellar', name: 'Cellar', elevation: -3, height: 2.5 }, { id: 'up', name: 'Upstairs', elevation: 4, height: 3, classified: { name: 'internal' } }],
  layers: [{ id: 'net', name: 'Network', visible: false, locked: true }, { id: 'furn', name: 'Furniture', visible: true, locked: false }],
  pieces: [
    piece('shelf-1', { kind: 'shelf', parentId: 'desk-1', position: [0.1, 0.74, 0.2], yaw: -0.4 }),
    piece('desk-1', {
      name: 'Ada\'s desk', levelId: 'up', layerId: 'furn', position: [1.25, 0, -2.5], yaw: 0.7, scale: [1.5, 1, 2], color: '#336699',
      modelId: 'office-7', binding: { kind: 'agent', id: 'agent-9' }, fields: [{ key: 'asset', value: 'A-17', classification: 'internal' }],
    }),
    piece('lamp-1', { kind: 'model', parentId: 'shelf-1', position: [0, 1.8, 0], mesh: 'lamp-model', layerId: 'net' }),
    piece('lamp-2', { kind: 'model', levelId: 'cellar', position: [2, 0, 2], scale: [2, 2, 2], mesh: 'lamp-model' }),
    piece('screen-1', { kind: 'screen', position: [0, 1.5, -4], imageUrl: 'https://files.example/slide.png' }),
  ],
  models: [lamp(pictured)],
  fields: [{ key: 'site', value: 'Berlin' }],
});

const documentOf = (data: ArrayBuffer): GltfObject => gltfJson(readGlb(data)!.json)!;
function twinIn(data: ArrayBuffer) {
  const { content } = openModel({ data });
  if (content.kind !== 'gltf') throw new Error('not a glTF');
  return readTwin(content.source);
}
/** The file as another tool saved it, with its JSON changed. */
function edited(data: ArrayBuffer, change: (document: GltfObject) => void): ArrayBuffer {
  const { bin } = readGlb(data)!;
  const document = documentOf(data);
  change(document);
  return writeGlb(document, bin!);
}
const nodesOf = (document: GltfObject) => document.nodes as { name?: string; translation?: number[]; extras?: { builderforce?: { level?: string; piece?: TwinPiece } } }[];

describe('a twin written and read again', () => {
  it('is equal to itself: levels, layers, nesting, elevation, bindings, notes and the embedded model with its materials and pictures', async () => {
    const twin = office(true);
    const { data, omitted } = await exportTwin(twin, { palette });
    expect(twinIn(data)).toEqual({ twin, warnings: [] });
    expect(omitted).toEqual([]);
  });

  it('comes back from importing the file, with a tree that any tool can show', async () => {
    const twin = office();
    const { data, triangles, nodes } = await exportTwin(twin, { palette });
    const imported = await importModel({ data, fileName: 'office.glb' });
    expect(imported.twin).toEqual(twin);
    expect(imported.report).toMatchObject({ triangles, nodes, unit: 'declared' });
    // The loader writes a name's spaces as underscores.
    expect(imported.object.getObjectByName('Ada\'s_desk')).toBeDefined();
  });

  it('does not change the picture bytes', async () => {
    const { data } = await exportTwin(office(true), { palette });
    const document = documentOf(data);
    expect(document.images).toHaveLength(1);
    expect(twinIn(data).twin!.models[0]!.images[0]!.bytes).toEqual(pngBytes(8, 8));
  });

  it('writes each shape once, however many pieces show it', async () => {
    const chairs = Array.from({ length: 40 }, (_, i) => piece(`chair-${i}`, { kind: 'chair', position: [i, 0, 0] }));
    const many = documentOf((await exportTwin({ name: 'Hall', levels: [], layers: [], models: [], pieces: chairs }, { palette })).data);
    const one = documentOf((await exportTwin({ name: 'Hall', levels: [], layers: [], models: [], pieces: chairs.slice(0, 1) }, { palette })).data);
    expect(many.meshes).toHaveLength((one.meshes as unknown[]).length);
  });
});

describe('what stays behind', () => {
  it('leaves out every confidential or restricted field and lists it', async () => {
    const twin: TwinDocument = {
      name: 'Secret site', classified: { name: 'confidential' }, levels: [{ id: 'up', name: 'Vault', elevation: 4, height: 3, classified: { name: 'restricted' } }],
      layers: [], fields: [{ key: 'owner', value: 'Jo Doe', classification: 'restricted' }, { key: 'site', value: 'Berlin' }],
      pieces: [
        piece('a', {
          name: 'Jo Doe', binding: { kind: 'person', id: 'person-1' }, kind: 'model', mesh: 'lamp-model', levelId: 'up',
          classified: { name: 'restricted', binding: 'confidential', mesh: 'confidential', modelId: 'restricted' },
        }),
        piece('b', { name: 'Desk', classified: { name: 'public' } }),
      ],
      models: [lamp(false), { ...lamp(false), id: 'spare' }],
    };
    const { data, omitted } = await exportTwin(twin, { palette });
    const text = new TextDecoder().decode(data);
    for (const secret of ['Jo Doe', 'person-1', 'Secret site', 'Vault', 'restricted', 'confidential', 'Brass']) expect(text).not.toContain(secret);
    expect(omitted).toHaveLength(7);
    expect(omitted).toEqual(expect.arrayContaining([
      { part: 'document', id: '', field: 'name', reason: 'confidential' },
      { part: 'document', id: '', field: 'owner', reason: 'restricted' },
      { part: 'level', id: 'up', field: 'name', reason: 'restricted' },
      { part: 'piece', id: 'a', field: 'name', reason: 'restricted' },
      { part: 'piece', id: 'a', field: 'binding', reason: 'confidential' },
      { part: 'piece', id: 'a', field: 'mesh', reason: 'confidential' },
      { part: 'model', id: 'spare', field: 'mesh', reason: 'unused' },
    ]));
    expect(twinIn(data).twin).toMatchObject({ name: '', fields: [{ key: 'site', value: 'Berlin' }], levels: [{ id: 'up', name: 'up' }], models: [] });
  });
});

describe('a file that has been elsewhere', () => {
  it('takes the place another tool moved a piece or level to', async () => {
    const { data } = await exportTwin(office(), { palette });
    const moved = edited(data, (document) => {
      for (const node of nodesOf(document)) {
        if (node.extras?.builderforce?.piece?.id === 'desk-1') node.translation = [3, 0, 1];
        if (node.extras?.builderforce?.level === 'up') node.translation = [0, 6, 0];
      }
    });
    const { twin } = twinIn(moved);
    const desk = twin!.pieces.find(({ id }) => id === 'desk-1')!;
    expect(desk.position).toEqual([3, 0, 1]);
    expect(desk.yaw).toBe(0.7);
    expect(twin!.levels.map(({ elevation }) => elevation)).toEqual([-3, 6]);
  });

  it('opens one written by a newer version as a plain model, and says so', async () => {
    const { data } = await exportTwin(office(), { palette });
    const newer = edited(data, (document) => {
      const [scene] = document.scenes as { extras: { builderforce: { version: number } } }[];
      scene!.extras.builderforce.version = 2;
    });
    const { twin, report } = await importModel({ data: newer });
    expect(twin).toBeNull();
    expect(report.warnings).toContain('newer-twin');
  });

  it('reads a foreign or damaged note as far as it makes sense', async () => {
    const { data } = await exportTwin(office(), { palette });
    const damaged = edited(data, (document) => {
      for (const node of nodesOf(document)) {
        const own = node.extras?.builderforce?.piece as Record<string, unknown> | undefined;
        if (own?.id === 'screen-1') own.kind = 'spaceship';
        if (own?.id === 'desk-1') Object.assign(own, { binding: { kind: 'planet', id: 'x' }, color: 'url(x)', modelId: 7 });
      }
    });
    const { twin } = twinIn(damaged);
    expect(twin!.pieces.map(({ id }) => id)).toEqual(['shelf-1', 'desk-1', 'lamp-1', 'lamp-2']);
    const desk = twin!.pieces[1]!;
    expect([desk.binding, desk.color, desk.modelId]).toEqual([undefined, undefined, undefined]);
  });
});

it('refuses to write a twin with nothing in it', async () => {
  await expect(exportTwin({ name: 'Empty', levels: [], layers: [], pieces: [], models: [] }, { palette })).rejects.toMatchObject({ code: 'no-geometry' });
});

describe('between a room design and a twin', () => {
  const item = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
  const url = 'https://files.example/part.stl';
  const design: CanvasRoomDesign = canvasRoomDesignFrom({
    schemaVersion: 3, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 },
    levels: [{ id: 'up', name: 'Upstairs', elevation: 4, height: 3 }], layers: [{ id: 'furn', name: 'Furniture', visible: true, locked: false }],
    furniture: [
      item('desk-1', { levelId: 'up', layerId: 'furn', position: [1, 0, 1], yaw: 0.5 }),
      item('part-1', { kind: 'model', parentId: 'desk-1', position: [0, 0.74, 0], model: { url, format: 'stl', size: [0.25, 1, 0.5] } }),
      item('sofa-1', { kind: 'sofa' }),
    ],
  });
  const { model } = readTwinModel({ data: stlFile(), format: 'stl' }, { id: 'part', name: 'Part' });
  const models = new Map([[url, model]]);

  it('goes through a file and back without a change', async () => {
    const { data } = await exportTwin(twinOfRoomDesign(design, { name: 'Office', models }), { palette });
    const { twin } = await importModel({ data });
    expect(roomDesignOfTwin(twin!, new Map([['part', { url, format: 'stl' as const }]]))).toEqual({ design, dropped: [] });
  });

  it('exports one level or one object with what is in it', () => {
    expect(twinOfRoomDesign(design, { name: 'Up', models, scope: { kind: 'level', levelId: 'up' } }).pieces.map(({ id }) => id)).toEqual(['desk-1', 'part-1']);
    const one = twinOfRoomDesign(design, { name: 'Desk', models, scope: { kind: 'piece', pieceId: 'desk-1' } });
    expect(one.room).toBeUndefined();
    expect(one.levels).toEqual([]);
    expect(one.pieces[0]).toEqual(item('desk-1', { layerId: 'furn' }));
    expect(one.pieces[1]).toMatchObject({ parentId: 'desk-1', mesh: 'part' });
  });

  it('never puts the upload\'s address in the twin, and names a piece whose model was not uploaded', () => {
    const twin = twinOfRoomDesign(design, { name: 'Office', models });
    expect(JSON.stringify(twin.pieces)).not.toContain('files.example');
    expect(roomDesignOfTwin(twin, new Map()).dropped).toEqual(['part-1']);
  });
});
