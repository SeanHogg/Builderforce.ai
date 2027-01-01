// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { Box3, Mesh, type MeshStandardMaterial, type Object3D } from 'three';
import { reachableFiles, staticSpecifiers } from '../../../../scripts/importGraph.mjs';
import { readTwinModel } from './__fixtures__/atOnce';
import { objFile, stepFile, stlFile, triangleGlb } from './__fixtures__/modelFiles';
import { importModel } from './importModel';
import { parsePreviewTriangles } from './mesh/index';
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
