import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { createStats } from '../stats';
import type { PlaneSpec } from '../types';
import { PlaneLayer } from './PlaneLayer';
import { PLAZA_CAPACITY, PlazaLayer } from './PlazaLayer';

const disc: PlaneSpec = { kind: 'disc', min: [-420, 4, -420], max: [420, 4, 420], tone: 1 };
const band: PlaneSpec = { kind: 'band', min: [0, 0, 0], max: [10, 0, 10], tone: 0 };

describe('regression: the world plaza is lit and shadow-receiving, the backdrop is fogged', () => {
    it('routes a disc plane to a lit, shadow-receiving cylinder, not the unlit backdrop quads', () => {
        const layer = new PlaneLayer(createStats(), { value: [new Vector3(0.1, 0.1, 0.1), new Vector3(0.5, 0.25, 0)] });
        layer.set([disc, band]);
        const plaza = layer.group.getObjectByName('plaza') as InstancedMesh;
        const quads = layer.group.getObjectByName('planes') as InstancedMesh;
        expect(plaza.material).toBeInstanceOf(MeshStandardMaterial);
        expect(plaza.receiveShadow).toBe(true);
        expect(plaza.count).toBe(1);
        expect(quads.count).toBe(1);
        expect((quads.material as ShaderMaterial).fog).toBe(true);
        expect((quads.material as ShaderMaterial).fragmentShader).not.toContain('discard');
        layer.dispose();
    });
});

describe('PlazaLayer', () => {
    it('stands each disc from the ground up to its height, across its rectangle', () => {
        const plaza = new PlazaLayer(createStats(), { value: [] });
        plaza.set([disc]);
        const m = new Matrix4();
        plaza.mesh.getMatrixAt(0, m);
        const position = new Vector3(), scale = new Vector3();
        m.decompose(position, new Quaternion(), scale);
        expect(scale.toArray()).toEqual([840, 4, 840]);
        expect(position.toArray()).toEqual([0, 2, 0]);
        plaza.dispose();
    });

    it('tints from the palette only when the tone changes', () => {
        const palette = { value: [new Vector3(0, 0, 0), new Vector3(1, 0, 0)] };
        const plaza = new PlazaLayer(createStats(), palette);
        plaza.set([disc]);
        expect(plaza.tint()).toBe(true);
        expect(plaza.tint()).toBe(false);
        palette.value[1]!.set(0, 1, 0);
        expect(plaza.tint()).toBe(true);
        plaza.dispose();
    });

    it('draws at most its capacity', () => {
        const plaza = new PlazaLayer(createStats(), { value: [] });
        const warn = console.warn;
        const warned: unknown[] = [];
        console.warn = (...args: unknown[]) => { warned.push(args); };
        try { plaza.set(Array.from({ length: PLAZA_CAPACITY + 1 }, () => disc)); } finally { console.warn = warn; }
        expect(plaza.mesh.count).toBe(PLAZA_CAPACITY);
        expect(warned).toHaveLength(1);
        plaza.dispose();
    });
});
