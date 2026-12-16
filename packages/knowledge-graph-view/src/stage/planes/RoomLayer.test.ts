import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, type InstancedMesh, type ShaderMaterial, type Vector3 } from 'three';
import { WORLD_INTERIOR_STACK_MS } from '@builderforce/agent-world/placement';
import { createStats } from '../stats';
import { PALETTE_SIZE, WORLD_TONE_ORDER } from '../tones';
import type { PlaneSpec } from '../types';
import { ROOM_LAYER_NAME, RoomLayer, roomsAnimating } from './RoomLayer';

const room = (x: number, extra: Partial<PlaneSpec> = {}): PlaneSpec => ({ kind: 'room', min: [x, 0, 0], max: [x + 1, 1, 1], tone: 3, ...extra });
const look = (layer: RoomLayer, i: number): number[] => {
    const mesh = layer.group.getObjectByName('rooms') as InstancedMesh;
    return Array.from((mesh.geometry.getAttribute('aLook').array as Float32Array).slice(i * 4, i * 4 + 4));
};

afterEach(() => { vi.unstubAllGlobals(); });

describe('RoomLayer tint, dim and rise', () => {
    it('writes a box\'s tint and dim, and the defaults for a plain box', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        layer.set([room(0), room(2, { tint: { tone: 7, strength: 0.45, pulse: true }, dim: 0.12 })], 0);
        expect(look(layer, 0)).toEqual([-1, 0, 0, 1]);
        expect(look(layer, 1)[0]).toBe(7);
        expect(look(layer, 1)[1]).toBeCloseTo(0.45, 6);
        expect(look(layer, 1)[2]).toBe(1);
        expect(look(layer, 1)[3]).toBeCloseTo(0.12, 6);
        layer.dispose();
    });

    it('regression: a new scene rises over the stack time; the same scene re-placed does not', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        layer.set([room(0)], 0);
        expect(layer.rising).toBe(1);
        layer.set([room(10), room(14)], 1000);
        expect(layer.rising).toBe(0);
        expect(layer.animating).toBe(true);
        layer.advance(1000 + WORLD_INTERIOR_STACK_MS / 2);
        expect(layer.rising).toBeGreaterThan(0.5);
        expect(layer.rising).toBeLessThan(1);
        layer.advance(1000 + WORLD_INTERIOR_STACK_MS);
        expect(layer.rising).toBe(1);
        expect(layer.animating).toBe(false);
        layer.set([room(10, { max: [11, 3, 1] }), room(14)], 5000);
        expect(layer.rising).toBe(1);
        layer.dispose();
    });

    it('asks for frames while a tint pulses, and never under reduced motion', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        const root = new Group();
        root.add(layer.group);
        layer.set([room(0, { tint: { tone: 2, strength: 0.28, pulse: true } })], 0);
        expect(layer.group.name).toBe(ROOM_LAYER_NAME);
        expect(roomsAnimating(root)).toBe(true);
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
        expect(roomsAnimating(root)).toBe(false);
        layer.set([room(20), room(30)], 100);
        expect(layer.rising).toBe(1);
        layer.dispose();
    });

    it('regression: paints World tones (a site roof) from their own uniform, not a mark-palette slot', () => {
        const layer = new RoomLayer(createStats(), { value: [] });
        layer.setWorldColors({ site1: '#ff7a59' });
        const material = (layer.group.getObjectByName('rooms') as InstancedMesh).material as ShaderMaterial;
        const roof = (material.uniforms.uWorld!.value as Vector3[])[WORLD_TONE_ORDER.indexOf('site1')]!;
        expect([roof.x, roof.y, roof.z].map((v) => Math.round(v * 255))).toEqual([255, 122, 89]);
        expect(material.vertexShader).toContain(`t >= ${PALETTE_SIZE}.0`);
        layer.dispose();
    });

    it('finds no motion where there is no room layer', () => {
        expect(roomsAnimating(new Group())).toBe(false);
    });
});
