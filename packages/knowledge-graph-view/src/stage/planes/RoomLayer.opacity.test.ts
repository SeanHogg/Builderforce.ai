import { describe, expect, it } from 'vitest';
import type { InstancedMesh, LineSegments, ShaderMaterial } from 'three';
import { createStats } from '../stats';
import type { PlaneSpec } from '../types';
import { ROOM_EDGE_OPACITY, RoomLayer } from './RoomLayer';

const room = (x: number, extra: Partial<PlaneSpec> = {}): PlaneSpec => ({ kind: 'room', min: [x, 0, 0], max: [x + 1, 1, 1], tone: 3, ...extra });
const materialOf = (layer: RoomLayer, name: string) => (layer.group.getObjectByName(name) as InstancedMesh | LineSegments).material as ShaderMaterial;

describe('regression: storey edges and dimmed floors are see-through, like the mockup', () => {
    it('draws the edges at .55 opacity, blended and writing no depth', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        const edges = materialOf(layer, 'rooms:edges');
        expect(ROOM_EDGE_OPACITY).toBe(0.55);
        expect(edges.transparent).toBe(true);
        expect(edges.depthWrite).toBe(false);
        expect(edges.vertexShader).toContain(`${ROOM_EDGE_OPACITY.toFixed(2)} * opacity`);
        layer.dispose();
    });

    it('draws a dimmed floor with true transparency (alpha), not a mix toward the background', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        layer.set([room(0), room(2, { dim: 0.12 })], 0);
        const solid = materialOf(layer, 'rooms'), dim = materialOf(layer, 'rooms:dim');
        // The solid boxes stay opaque and write depth (shapes stand on them); the dimmed ones blend and write none.
        expect(solid.transparent).toBe(false);
        expect(solid.depthWrite).toBe(true);
        expect(dim.transparent).toBe(true);
        expect(dim.depthWrite).toBe(false);
        expect(solid.uniforms.uDim!.value).toBe(0);
        expect(dim.uniforms.uDim!.value).toBe(1);
        // Both box meshes read the same boxes; each collapses the other's.
        expect((layer.group.getObjectByName('rooms:dim') as InstancedMesh).count).toBe(2);
        expect(solid.vertexShader).toContain('vAlpha');
        expect(solid.fragmentShader).toContain('vAlpha)');
        expect(solid.vertexShader).not.toMatch(/mix\(uPalette\[\d+\], c,/);
        layer.dispose();
    });
});
