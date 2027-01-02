// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { reachableFiles, staticSpecifiers } from '../../../../scripts/importGraph.mjs';
import { parsePreviewTriangles, readTwinModel } from './__fixtures__/atOnce';
import { dataUri, listsGlb, objFile, pngBytes, stepFile, stlFile, triangleGlb } from './__fixtures__/modelFiles';
import { importModel } from './importModel';
import { stepUnitMetres } from './mesh/meshFrame';

const boxOf = (object: Object3D): Box3 => new Box3().setFromObject(object, true);
const close = (actual: readonly number[], expected: readonly number[]): void => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 5));
};
const firstMesh = (object: Object3D): Mesh => {
  let found: Mesh | undefined;
  object.traverse((child) => { if (!found && child instanceof Mesh) found = child; });
  if (!found) throw new Error('no mesh');
  return found;
};

describe('importing a GLB', () => {
  const nested = {
    nodes: [{ name: 'Site', children: [1], translation: [40, 10, 5] }, { name: 'Tower', mesh: 0, extras: { asset: 'A-17' }, scale: [3, 3, 3] }],
  };

  it('keeps names, structure, materials and extras', async () => {
    const { object, paintable, twin } = await importModel({ data: triangleGlb(nested) });
    const tower = object.getObjectByName('Tower')!;
    expect(tower.parent?.name).toBe('Site');
    expect(tower.userData).toMatchObject({ asset: 'A-17' });
    const material = firstMesh(object).material as MeshStandardMaterial;
    expect([material.name, material.color.getHex(), material.roughness]).toEqual(['Brick', 0xff0000, 0.5]);
    expect(paintable).toBe(false);
    expect(twin).toBeNull();
  });

  it('keeps its real size in metres, standing on the floor and centred', async () => {
    const { object, report } = await importModel({ data: triangleGlb(nested) });
    expect(report).toMatchObject({ format: 'glb', unit: 'declared', triangles: 1, nodes: 2, textures: 0, warnings: [] });
    close(report.size, [3, 6, 1.5]);
    const box = boxOf(object);
    close(box.min.toArray(), [-1.5, 0, -0.75]);
    close(box.max.toArray(), [1.5, 6, 0.75]);
  });

  it('hands out copies that share one geometry, and frees it once', async () => {
    const model = await importModel({ data: triangleGlb() });
    const copy = model.instance();
    const { geometry } = firstMesh(model.object);
    expect(copy).not.toBe(model.object);
    expect(firstMesh(copy).geometry).toBe(geometry);
    const freed = vi.fn();
    geometry.addEventListener('dispose', freed);
    model.dispose();
    expect(freed).toHaveBeenCalledTimes(1);
  });
});

describe('a GLB as Blender writes one', () => {
  /** An empty with one object in it that has a material for each of its two parts, off the origin, with a picture on the first. */
  const chair = (picture: object = {}) => listsGlb([
    [new Uint16Array([0, 1, 2]), 'SCALAR'], [new Float32Array([0, 0, 1, 0, 0, 1]), 'VEC2'],
  ], {
    asset: { version: '2.0', generator: 'Khronos glTF Blender I/O v4.2.57' },
    scenes: [{ name: 'Scene', nodes: [1] }],
    nodes: [{ name: 'Seat', mesh: 0, translation: [0, 0.5, 0], scale: [2, 2, 2] }, { name: 'Chair', children: [0], translation: [12, 0, -3] }],
    meshes: [{ name: 'Cube.001', primitives: [
      { attributes: { POSITION: 0, TEXCOORD_0: 2 }, indices: 1, material: 0 }, { attributes: { POSITION: 0, TEXCOORD_0: 2 }, indices: 1, material: 1 },
    ] }],
    materials: [
      { name: 'Wood', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0, 1, 0, 1], metallicFactor: 0, roughnessFactor: 0.75, ...picture } },
      { name: 'Steel', pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1], metallicFactor: 1, roughnessFactor: 0.25 } },
    ],
    ...('baseColorTexture' in picture ? { textures: [{ source: 0 }], images: [{ name: 'Oak', uri: dataUri(pngBytes(8, 8), 'image/png') }] } : {}),
  });

  it('regression: keeps every material and the objects\' names, stands upright and has its real size', async () => {
    const { object, report, paintable } = await importModel({ data: chair() });
    const materials = new Map<string, MeshStandardMaterial>();
    object.traverse((child) => { if (child instanceof Mesh) materials.set((child.material as MeshStandardMaterial).name, child.material as MeshStandardMaterial); });
    expect([...materials].map(([name, { color, metalness, roughness }]) => [name, color.getHex(), metalness, roughness])).toEqual([
      ['Wood', 0x00ff00, 0, 0.75], ['Steel', 0x0000ff, 1, 0.25],
    ]);
    expect(object.getObjectByName('Seat')!.parent?.name).toBe('Chair');
    // 1 × 2 × 0.5 m at twice its size: its tall side is the height, and it stands on the floor.
    close(report.size, [2, 4, 1]);
    close(boxOf(object).min.toArray(), [-1, 0, -0.5]);
    expect(report).toMatchObject({ unit: 'declared', warnings: [] });
    expect(paintable).toBe(false);
  });

  it('regression: keeps its picture as the very bytes of the file', () => {
    const { model } = readTwinModel({ data: chair({ baseColorTexture: { index: 0 } }) }, { id: 'm1', name: 'Chair' });
    expect(model.materials.map(({ name }) => name)).toEqual(['Wood', 'Steel']);
    expect(model.materials[0]!.textures.color).toMatchObject({ image: 0 });
    expect(model.images).toEqual([{ mimeType: 'image/png', bytes: pngBytes(8, 8) }]);
  });
});

describe('which way is up and how big', () => {
  it('regression: an STL, written with Z up, stands upright instead of lying on its side', async () => {
    const { object, report, paintable } = await importModel({ data: stlFile(), format: 'stl' });
    // 1 × 2 × 4 in the file; its tall side is the height here, and with no unit in the file the largest side is 1 m.
    close(report.size, [0.25, 1, 0.5]);
    close(boxOf(object).min.toArray(), [-0.125, 0, -0.25]);
    expect(report).toMatchObject({ unit: 'none', warnings: ['axis-assumed', 'no-units'] });
    expect(paintable).toBe(true);
  });

  it('turns it without mirroring: what was at the back stays at the back', async () => {
    const { object } = await importModel({ data: stlFile(), format: 'stl' });
    const positions = firstMesh(object).geometry.getAttribute('position');
    // The corner at y = 2 in the file is at −Z in the room.
    close([positions.getX(1), positions.getY(1), positions.getZ(1)], [1, 0, -2]);
  });

  it('takes an OBJ as Y up', async () => {
    close((await importModel({ data: objFile(), format: 'obj' })).report.size, [0.25, 0.5, 1]);
  });

  it.each([
    ['millimetres it declares', "#1=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.));", 0.001, 'declared'],
    ['metres it declares', '#1=(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT($,.METRE.));', 1, 'declared'],
    ['inches, though it names the millimetre they are defined by', "#1=SI_UNIT(.MILLI.,.METRE.);\n#2=(CONVERSION_BASED_UNIT('INCH',#3));", 0.0254, 'declared'],
    ['no unit, read as millimetres', '', 0.001, 'assumed'],
  ] as const)('reads a STEP file in %s', async (_what, line, metres, unit) => {
    const { report } = await importModel({ data: stepFile(line), format: 'step' });
    close(report.size, [1 * metres, 4 * metres, 2 * metres]);
    expect(report.unit).toBe(unit);
    expect(report.warnings.includes('no-units')).toBe(unit === 'assumed');
  });

  it('has no unit for a file that names none', () => {
    expect(stepUnitMetres('ISO-10303-21;')).toBeNull();
  });

  it('regression: the flat preview shows a Y-up file upright too', () => {
    const heights = parsePreviewTriangles(triangleGlb(), 'glb').flatMap(({ vertices }) => vertices.map(([, , z]) => z));
    expect(Math.max(...heights) - Math.min(...heights)).toBe(2);
    expect(parsePreviewTriangles(stlFile(), 'stl')[0]!.vertices[2]).toEqual([0, 0, 4]);
  });
});

describe('readTwinModel', () => {
  it('reads the same model as plain data, at rest and at the same size', async () => {
    const { model, report } = readTwinModel({ data: triangleGlb() }, { id: 'm1', name: 'Tower' });
    expect(report).toEqual((await importModel({ data: triangleGlb() })).report);
    expect(model).toMatchObject({ id: 'm1', name: 'Tower', size: [1, 2, 0.5] });
    expect(model.nodes.map(({ name, parent }) => [name, parent])).toEqual([['Tower', null], ['Tower', 0]]);
    close(model.nodes[0]!.position, [-0.5, 0, -0.25]);
    expect(model.materials[0]).toMatchObject({ name: 'Brick', color: [1, 0, 0, 1], roughness: 0.5 });
  });
});

describe('what the engine costs a host', () => {
  const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const reaches = (entry: string, package_: RegExp) => reachableFiles(path.join(SRC, entry))
    .flatMap((file: string) => staticSpecifiers(readFileSync(file, 'utf8'), file)).filter((specifier: string) => package_.test(specifier));

  it('regression: the main entry never loads the loader or exporter with itself', () => {
    expect(reaches('index.ts', /^three\/examples\/jsm\/(loaders|exporters)\//)).toEqual([]);
  });

  it('regression: the preview readers need no three at all', () => {
    expect(reaches('models/mesh/index.ts', /^three(\/|$)/)).toEqual([]);
  });
});
