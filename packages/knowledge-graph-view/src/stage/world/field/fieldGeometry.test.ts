import { describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { handleTag } from '../../interaction/affordances';
import type { StageBus } from '../../anchor/stageBus';
import { drawEdge, edgeCurve, pointOn } from './edgePaths';
import { fenceBoxes } from './fence';
import { fieldSheet } from './FieldAreas';
import { fieldCurves, fieldObjects } from './fieldObjects';
import { FieldPreview, fieldPreviewOf, previewRect } from './fieldPreview';
import { objectsInBox, roomForGrips, screenBoxOf } from './fieldScreen';
import { liftObjects } from './liftObjects';
import { Ribbons } from './ribbons';

const box = (x: number, z: number, width = 4, depth = 2) => ({ x, z, width, depth });
const row = (id: string, x: number, z: number) => ({ id, title: id, object: box(x, z) });

describe('a connection’s path', () => {
    it('runs from border to border, and there and back are two paths', () => {
        const there = edgeCurve(box(0, 0), box(20, 0))!, back = edgeCurve(box(20, 0), box(0, 0))!;
        expect(there.a.x).toBeGreaterThan(2);
        expect(there.b.x).toBeLessThan(18);
        expect(Math.sign(pointOn(there, 0.5).z)).toBe(-Math.sign(pointOn(back, 0.5).z));
    });

    it('draws nothing between objects that lie over each other', () => {
        expect(edgeCurve(box(0, 0), box(0, 0))).toBeNull();
        expect(edgeCurve(box(0, 0), box(1, 0))).toBeNull();
    });

    it('five hundred connections are one geometry with every index inside it', () => {
        const ribbons = new Ribbons();
        for (let i = 0; i < 500; i += 1) drawEdge(ribbons, edgeCurve(box(0, i * 3), box(20, i * 3))!, 0.05, 0, [1, 1, 1, 1]);
        const vertices = ribbons.positions.length / 3;
        expect(ribbons.tones).toHaveLength(vertices * 4);
        expect(ribbons.index.every((i) => i < vertices)).toBe(true);
        expect(ribbons.positions.every(Number.isFinite)).toBe(true);
    });

    it('regression: the style a person chose is drawn: broken lines, the ends, and the shortest way', () => {
        const curve = edgeCurve(box(0, 0), box(20, 0))!;
        const triangles = (style?: Parameters<typeof drawEdge>[5]) => {
            const ribbons = new Ribbons();
            drawEdge(ribbons, curve, 0.05, 0, [1, 1, 1, 1], style);
            return ribbons.index.length / 3;
        };
        const plain = triangles();
        // A head is two arms of two triangles; an open one differs in where it lies and how large it is (`streets.regression.test.ts`).
        expect(triangles({ ends: 'both' })).toBe(plain + 4);
        expect(triangles({ ends: 'none' })).toBe(plain - 4);
        expect(triangles({ ends: 'open' })).toBe(plain);
        expect(triangles({ dash: 'dashed' })).toBeGreaterThan(plain);
        expect(triangles({ dash: 'dotted' })).toBeGreaterThan(triangles({ dash: 'dashed' }));
        expect(edgeCurve(box(0, 0), box(20, 0), true)!.c.z).toBe(0);
    });

    it('follows an object on its way, and skips an end that is not on the field', () => {
        const objects = fieldObjects([row('a', 0, 0), row('b', 20, 0), { id: 'c', title: 'c' }]);
        const edges = [{ id: '1', from: 'a', to: 'b', label: '' }, { id: '2', from: 'a', to: 'c', label: '' }];
        const [still, missing] = fieldCurves(edges, objects, { offsets: null, size: null });
        const [moved] = fieldCurves(edges, objects, { offsets: new Map([['b', { x: 0, z: 10 }]]), size: null });
        expect(missing).toBeNull();
        expect(moved!.b.z).toBeGreaterThan(still!.b.z + 5);
    });
});

describe('ribbons', () => {
    it('a line with no length draws nothing, and an outline closes its four sides', () => {
        const ribbons = new Ribbons();
        ribbons.strip([{ x: 1, z: 1 }, { x: 1, z: 1 }], 1, 0, [0, 0, 0, 1]);
        expect(ribbons.index).toHaveLength(0);
        ribbons.outline(box(0, 0), 0.1, 0, [0, 0, 0, 1]);
        expect(ribbons.index).toHaveLength(4 * 6);
    });
});

describe('the preview of a gesture', () => {
    it('moves and sizes what shows; a size keeps the far-left corner still', () => {
        const shown = previewRect('a', box(10, 10), { offsets: new Map([['a', { x: 1, z: 2 }]]), size: { id: 'a', width: 6, depth: 4 } });
        expect(shown).toEqual({ x: 12, z: 13, width: 6, depth: 4 });
        expect(previewRect('b', box(1, 1), { offsets: new Map(), size: null })).toEqual(box(1, 1));
    });

    it('is one per stage, tells its readers and asks for a frame', () => {
        const bus = { invalidate: vi.fn() } as unknown as StageBus, told = vi.fn();
        const preview = fieldPreviewOf(bus);
        expect(fieldPreviewOf(bus)).toBe(preview);
        const off = preview.subscribe(told);
        preview.set({ ghost: box(0, 0) });
        preview.clear();
        preview.clear();
        off();
        preview.set({ ghost: null });
        expect(told).toHaveBeenCalledTimes(2);
        expect(bus.invalidate).toHaveBeenCalledTimes(3);
        expect(new FieldPreview(() => {}).state.ghost).toBeNull();
    });
});

describe('objects under a drag', () => {
    it('regression: they follow in their own layer’s scale and go back exactly, so the host’s write is the only move', () => {
        const scene = new Group(), layer = new Group(), card = new Group(), other = new Group();
        layer.scale.setScalar(U);
        card.userData = handleTag({ key: 'a', kind: 'card', name: 'a' });
        other.userData = handleTag({ key: 'b', kind: 'card', name: 'b' });
        card.position.set(1, 0, 2);
        layer.add(card, other);
        scene.add(layer);
        const lift = liftObjects(scene, new Set(['a']));
        lift.offset(3, -1);
        expect(card.position.x).toBeCloseTo(4);
        expect(card.position.z).toBeCloseTo(1);
        expect(other.position.x).toBe(0);
        lift.restore();
        expect([card.position.x, card.position.z]).toEqual([1, 2]);
    });
});

describe('the field on the screen', () => {
    const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 1, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = x / U * 10; out[1] = z / U * 10; return true; } } as Projector;

    it('finds the objects whose middle a selecting box holds', () => {
        const objects = fieldObjects([row('a', 10, 10), row('b', 50, 50)]);
        expect(objectsInBox(projector, objects, { left: 0, top: 0, right: 200, bottom: 200 })).toEqual(['a']);
    });

    it('gives a far, tiny object room for its grips, and none to one off the stage', () => {
        const small = screenBoxOf(projector, box(20, 20, 0.5, 0.5))!;
        const room = roomForGrips(small, 44, 2);
        expect(room.right - room.left).toBeGreaterThanOrEqual(88);
        expect(room.bottom - room.top).toBeGreaterThanOrEqual(132);
        expect(screenBoxOf(projector, box(900, 0))).toBeNull();
    });
});

describe('a fenced area', () => {
    it('has a post at each corner and keeps its rails on its border', () => {
        const boxes = fenceBoxes(10, 6);
        for (const x of [-5, 5]) for (const z of [-3, 3]) expect(boxes.some(({ at }) => at[0] === x && at[2] === z)).toBe(true);
        expect(boxes.every(({ at }) => Math.abs(at[0]) <= 5 && Math.abs(at[2]) <= 3)).toBe(true);
    });

    it('a sheet lies under objects beyond the world’s ground only', () => {
        expect(fieldSheet(null)).toBeNull();
        expect(fieldSheet(box(60, 0, 20, 20))).toBeNull();
        expect(fieldSheet(box(200, 0, 20, 20))).toMatchObject({ x: 200, width: 32 });
    });
});
