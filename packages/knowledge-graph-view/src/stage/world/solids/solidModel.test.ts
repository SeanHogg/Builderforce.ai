import { describe, expect, it } from 'vitest';
import { Color, InstancedMesh, MeshStandardMaterial, Vector3 } from 'three';
import { shapeGeometry, UNIT_BOX } from '../worldShapes';
import { writeSolids } from './InstancedSolids';
import { mergeSolids, paintMerged } from './mergeSolids';
import { groupSolids, solidColour, solidMatrix, solidShape, type Solid } from './solidModel';

type Tone = 'wall' | 'lamp';
const TONES = { wall: 'rgb(255, 0, 0)', lamp: 'rgb(0, 0, 255)' } as const;
const solid = (over: Partial<Solid<Tone>> = {}): Solid<Tone> => ({ shape: 'box', x: 0, y: 0, z: 0, w: 2, h: 4, d: 6, tone: 'wall', ...over });

/** The box a solid fills. */
function extent(one: Solid<Tone>) {
    const geometry = shapeGeometry(solidShape(one)).applyMatrix4(solidMatrix(one));
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    return { min: min.toArray(), max: max.toArray() };
}

describe('a solid', () => {
    it.each<[string, Partial<Solid<Tone>>]>([
        ['a box', {}],
        ['a box with rounded edges', { round: 0.4 }],
        ['a cylinder', { shape: 'cyl', d: 2 }],
        ['a dome', { shape: 'dome', d: 2, h: 1 }],
        ['a prism', { shape: 'prism', outline: [-0.5, 0, 0.5, 0, 0, 1] }],
        ['a ball', { shape: 'ball', d: 2 }],
    ])('stands on its foot and fills its size: %s', (_name, over) => {
        const one = solid({ x: 10, y: 3, z: -5, ...over }), { min, max } = extent(one);
        expect(min[1]).toBeCloseTo(3, 5);
        expect(max[1]).toBeCloseTo(3 + one.h, 5);
        expect(max[0]! - min[0]!).toBeCloseTo(one.w, 1);
        expect((max[2]! + min[2]!) / 2).toBeCloseTo(-5, 5);
    });

    it('a ring fills its width and height, its tube as deep as it says', () => {
        const { min, max } = extent(solid({ shape: 'ring', w: 2, h: 2, d: 0.4 }));
        expect(max[0]).toBeCloseTo(1, 1);
        expect(max[1]! - min[1]!).toBeCloseTo(2, 1);
        expect(max[2]! - min[2]!).toBeCloseTo(0.4, 1);
    });

    it('tilts about its foot; a ring about its middle', () => {
        const foot = new Vector3(0, -0.5, 0).applyMatrix4(solidMatrix(solid({ x: 1, y: 2, z: 3, tilt: [0.7, -0.4] })));
        expect(foot.toArray().map((v) => Number(v.toFixed(5)))).toEqual([1, 2, 3]);
        const middle = new Vector3().applyMatrix4(solidMatrix(solid({ shape: 'ring', x: 1, y: 2, z: 3, h: 2, tilt: [Math.PI / 2, 0] })));
        expect(middle.toArray().map((v) => Number(v.toFixed(5)))).toEqual([1, 3, 3]);
    });

    it('equal looks share one geometry, whatever their size and place; what glows is a group of its own', () => {
        const groups = groupSolids([solid(), solid({ x: 9, w: 1 }), solid({ unlit: true }), solid({ round: 0.5 }), solid({ shape: 'cyl' }), solid({ shape: 'cyl', top: 0.5 })]);
        expect(groups.map(({ solids, unlit }) => [solids.length, unlit])).toEqual([[2, false], [1, true], [1, false], [1, false], [1, false]]);
        expect(groups[0]!.shape).toBe(UNIT_BOX);
        expect(new Set(groups.map(({ key }) => key)).size).toBe(groups.length);
    });

    it('takes its tone from the theme, made lighter or darker', () => {
        const of = (shade?: 'light' | 'deep') => solidColour({ tone: 'wall' as const, shade }, TONES, new Color()).clone();
        expect(of().equals(new Color(TONES.wall))).toBe(true);
        expect(of('light').g).toBeGreaterThan(0);
        expect(of('deep').r).toBeLessThan(of().r);
    });
});

describe('many solids in one draw', () => {
    const solids = [solid(), solid({ x: 10, tone: 'lamp' }), solid({ shape: 'cyl', z: 20, d: 2 })];

    it('regression: a merged list holds every solid where it stands, in its own colour', () => {
        const merged = mergeSolids(solids), { geometry, parts } = merged;
        paintMerged(merged, TONES);
        const position = geometry.getAttribute('position'), colour = geometry.getAttribute('color');
        expect(parts.reduce((sum, { vertices }) => sum + vertices, 0)).toBe(position.count);
        let vertex = 0;
        for (const { solid: one, vertices } of parts) {
            const want = new Color(TONES[one.tone]);
            for (const end = vertex + vertices; vertex < end; vertex += 1) {
                expect(Math.abs(position.getX(vertex) - one.x)).toBeLessThanOrEqual(one.w / 2 + 1e-4);
                expect(Math.abs(position.getZ(vertex) - one.z)).toBeLessThanOrEqual(one.d / 2 + 1e-4);
                expect([colour.getX(vertex), colour.getY(vertex), colour.getZ(vertex)]).toEqual([want.r, want.g, want.b].map(Math.fround));
            }
        }
        expect(Math.max(...geometry.index!.array)).toBe(position.count - 1);
        geometry.dispose();
    });

    it('regression: another theme repaints the same geometry and lays nothing out again', () => {
        const merged = mergeSolids(solids), before = [...merged.geometry.getAttribute('position').array];
        paintMerged(merged, TONES);
        paintMerged(merged, { wall: 'rgb(0, 255, 0)', lamp: 'rgb(0, 255, 0)' });
        expect(merged.geometry.getAttribute('color').getY(0)).toBe(1);
        expect([...merged.geometry.getAttribute('position').array]).toEqual(before);
        merged.geometry.dispose();
    });

    it('writes each copy of an instanced list at its place and in its colour', () => {
        const own = solids.slice(0, 2), mesh = new InstancedMesh(shapeGeometry(UNIT_BOX), new MeshStandardMaterial(), own.length);
        writeSolids(mesh, own, TONES);
        const colour = new Color();
        mesh.getColorAt(1, colour);
        expect(colour.b).toBeCloseTo(1);
        expect(mesh.instanceMatrix.array[16 + 12]).toBeCloseTo(10);
        mesh.dispose();
    });
});
