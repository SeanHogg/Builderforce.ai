/**
 * Puts the World's own shapes into one embedded model of a 3D file: the same solids the stage merges (`mergeSolids`), each thing one
 * painted mesh, and its lights one mesh for each colour. A shape that stands in many places is in the file once. Design units. Pure
 * three.js; every geometry is disposed here.
 */

import type { TwinMaterial, TwinMesh, TwinModel, TwinNode } from '@builderforce/stage3d/models';
import { Color, Euler, Quaternion, SRGBColorSpace, type BufferGeometry } from 'three';
import type { Ribbons } from '../field/ribbons';
import type { FigurePart } from '../landmarks/figurePart';
import { mergeSolids, paintMerged } from '../solids/mergeSolids';
import { solidColour, type Solid } from '../solids/solidModel';
import { shapeGeometry } from '../worldShapes';

type Triple = readonly [number, number, number];
export interface NodePlace { at?: Triple; yaw?: number; rotation?: Triple; scale?: Triple }

/** The stage's lit surface, near enough for any other tool. */
const SURFACE = { metalness: 0, roughness: 0.85 } as const;
const colour = new Color();
const linear = (css: string): [number, number, number] => { colour.set(css); return [colour.r, colour.g, colour.b]; };

const quaternionOf = ({ yaw = 0, rotation }: NodePlace): [number, number, number, number] =>
    new Quaternion().setFromEuler(rotation ? new Euler(...rotation) : new Euler(0, yaw, 0)).toArray() as [number, number, number, number];

/** A geometry's own arrays; it is disposed. Triangles without an index stay so. */
function arraysOf(geometry: BufferGeometry, painted: boolean): Omit<TwinMesh, 'material'> {
    const values = (name: string) => new Float32Array(geometry.getAttribute(name).array);
    const mesh = {
        positions: values('position'), normals: values('normal'),
        ...(painted && { colors: { values: values('color'), width: 3 as const } }),
        ...(geometry.index && { indices: new Uint32Array(geometry.index.array) }),
    };
    geometry.dispose();
    return mesh;
}

/** Flat triangles, each in the order that turns its face to the sky. */
function facingUp(positions: readonly number[], index: readonly number[]): Uint32Array {
    const out = new Uint32Array(index), x = (corner: number) => positions[corner * 3]!, z = (corner: number) => positions[corner * 3 + 2]!;
    for (let i = 0; i < out.length; i += 3) {
        const [a, b, c] = [out[i]!, out[i + 1]!, out[i + 2]!];
        if ((z(b) - z(a)) * (x(c) - x(a)) < (x(b) - x(a)) * (z(c) - z(a))) { out[i + 1] = c; out[i + 2] = b; }
    }
    return out;
}

export class ModelBuilder {
    private readonly nodes: TwinNode[];
    private readonly meshes: TwinMesh[] = [];
    private readonly materials: TwinMaterial[] = [];
    private readonly materialAt = new Map<string, number>();
    /** What a shape was made into, by its name: its meshes. */
    private readonly made = new Map<string, readonly number[]>();
    private reach = 0;
    private top = 0;

    /** `offset` moves everything: the file is measured from there. */
    constructor(private readonly id: string, private readonly name: string, offset: Triple = [0, 0, 0]) {
        this.nodes = [{ name, parent: null, position: [...offset], rotation: [0, 0, 0, 1], scale: [1, 1, 1] }];
    }

    get count(): number { return this.nodes.length; }

    /** A named part with nothing in it yet, and its number. */
    node(name: string, place: NodePlace = {}, parent = 0): number {
        this.nodes.push({ name, parent, position: [...(place.at ?? [0, 0, 0])], rotation: quaternionOf(place), scale: [...(place.scale ?? [1, 1, 1])] });
        return this.nodes.length - 1;
    }

    /** How far from the middle and how high something reaches. */
    covers(far: number, height: number): void {
        this.reach = Math.max(this.reach, far);
        this.top = Math.max(this.top, height);
    }

    private material(key: string, look: Partial<TwinMaterial> & Pick<TwinMaterial, 'name'>): number {
        const known = this.materialAt.get(key);
        if (known !== undefined) return known;
        this.materials.push({ color: [1, 1, 1, 1], ...SURFACE, emissive: [0, 0, 0], doubleSided: false, alpha: 'OPAQUE', alphaCutoff: 0.5, textures: {}, ...look });
        this.materialAt.set(key, this.materials.length - 1);
        return this.materials.length - 1;
    }

    private mesh(parts: Omit<TwinMesh, 'material'>, material: number): number {
        this.meshes.push({ ...parts, material });
        return this.meshes.length - 1;
    }

    private place(meshes: readonly number[], under: number, name: string, place?: NodePlace): void {
        for (const mesh of meshes) this.nodes[this.node(name, place, under)]!.mesh = mesh;
    }

    /** Solids under a part: what takes the light as one mesh, and its lights by their colour. `key`: these solids in these colours, once in the file. */
    solids<Tone extends string>(under: number, solids: readonly Solid<Tone>[], tones: Readonly<Record<Tone, string>>, place?: NodePlace, key?: string): void {
        const known = key === undefined ? undefined : this.made.get(key), meshes = known ?? this.meshesOf(solids, tones);
        if (key !== undefined && !known) this.made.set(key, meshes);
        this.place(meshes, under, this.nodes[under]!.name, place);
    }

    private meshesOf<Tone extends string>(solids: readonly Solid<Tone>[], tones: Readonly<Record<Tone, string>>): number[] {
        const lit = solids.filter(({ unlit }) => !unlit), lights = new Map<string, Solid<Tone>[]>(), meshes: number[] = [];
        for (const solid of solids) {
            if (!solid.unlit) continue;
            const css = `#${solidColour(solid, tones, colour).getHexString()}`, same = lights.get(css);
            if (same) same.push(solid); else lights.set(css, [solid]);
        }
        if (lit.length) {
            const merged = mergeSolids(lit);
            paintMerged(merged, tones);
            meshes.push(this.mesh(arraysOf(merged.geometry, true), this.material('painted', { name: 'Painted' })));
        }
        for (const [css, own] of lights) meshes.push(this.mesh(arraysOf(mergeSolids(own).geometry, false), this.light(css)));
        return meshes;
    }

    /** It gives this colour off, whatever falls on it. */
    private light(css: string): number {
        return this.material(`light|${css}`, { name: 'Light', color: [0, 0, 0, 1], emissive: linear(css), roughness: 1 });
    }

    /** A part that is no solid, at all its places. */
    figure<Tone extends string>(under: number, part: Omit<FigurePart, 'tone'> & { readonly tone: Tone }, tones: Readonly<Record<Tone, string>>): void {
        const { shape, tone, at, yaw, rotation, glow = 0, opacity = 1, metalness = SURFACE.metalness, roughness = SURFACE.roughness, twoSided = false } = part;
        const css = tones[tone], look = [css, glow, opacity, metalness, roughness, twoSided].join('|'), key = `${shape.join(',')}|${look}`;
        const [r, g, b] = linear(css);
        const meshes = this.made.get(key) ?? [this.mesh(arraysOf(shapeGeometry(shape), false), this.material(look, {
            name: 'Part', color: [r, g, b, opacity], emissive: [r * glow, g * glow, b * glow], metalness, roughness, doubleSided: twoSided, alpha: opacity < 1 ? 'BLEND' : 'OPAQUE',
        }))];
        this.made.set(key, meshes);
        at.forEach((spot, i) => this.place(meshes, under, this.nodes[under]!.name, { at: spot, ...(rotation ? { rotation } : { yaw: yaw?.[i] ?? 0 }) }));
    }

    /** What is painted flat on the ground. It faces up. */
    ribbons(under: number, { positions, tones, index }: Pick<Ribbons, 'positions' | 'tones' | 'index'>): void {
        if (!index.length) return;
        const normals = new Float32Array(positions.length), values = new Float32Array(tones.length);
        for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
        for (let i = 0; i < tones.length; i += 4) {
            colour.setRGB(tones[i]!, tones[i + 1]!, tones[i + 2]!, SRGBColorSpace).toArray(values, i);
            values[i + 3] = tones[i + 3]!;
        }
        const mesh = this.mesh({ positions: new Float32Array(positions), normals, colors: { values, width: 4 }, indices: facingUp(positions, index) },
            this.material('ground', { name: 'Ground paint', alpha: 'BLEND', roughness: 1 }));
        this.place([mesh], under, this.nodes[under]!.name);
    }

    /** A flat ground with its colours in its corners; it is disposed. */
    ground(under: number, geometry: BufferGeometry): void {
        const count = geometry.getAttribute('position').count, normals = new Float32Array(count * 3);
        for (let i = 1; i < normals.length; i += 3) normals[i] = 1;
        const positions = new Float32Array(geometry.getAttribute('position').array), values = new Float32Array(geometry.getAttribute('color').array);
        const indices = new Uint32Array(geometry.index!.array);
        geometry.dispose();
        this.place([this.mesh({ positions, normals, colors: { values, width: 3 }, indices }, this.material('painted', { name: 'Painted' }))], under, this.nodes[under]!.name);
    }

    /** The model; null when nothing was put in it. */
    model(): TwinModel | null {
        if (!this.meshes.length) return null;
        const { id, name, nodes, meshes, materials } = this;
        return { id, name, nodes, meshes, materials, images: [], size: [this.reach * 2, this.top, this.reach * 2] };
    }
}
