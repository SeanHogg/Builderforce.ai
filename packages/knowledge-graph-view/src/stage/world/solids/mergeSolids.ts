/**
 * Many solids as ONE geometry: each solid's own shape (`solidModel.ts`), moved to where it stands, joined into a single list of
 * triangles, its tone in the vertex colours. Two hundred different parts of a building are then one draw. A theme change writes the
 * colours again and moves nothing. Pure three.js.
 */

import { BufferAttribute, BufferGeometry, Color, Matrix3, Vector3 } from 'three';
import { shapeGeometry } from '../worldShapes';
import { groupSolids, solidColour, solidMatrix, type Solid } from './solidModel';

export interface MergedGeometry<Tone extends string> {
    readonly geometry: BufferGeometry;
    /** The solids in the order they lie in the geometry, each with how many vertices it has. */
    readonly parts: readonly { readonly solid: Solid<Tone>; readonly vertices: number }[];
}

/** The solids joined; the caller owns and disposes the geometry. Colour it with {@link paintMerged}. */
export function mergeSolids<Tone extends string>(solids: readonly Solid<Tone>[]): MergedGeometry<Tone> {
    const sources = groupSolids(solids).map((group) => ({ ...group, source: shapeGeometry(group.shape) }));
    let vertices = 0, corners = 0;
    for (const { source, solids: own } of sources) {
        const count = source.getAttribute('position').count;
        vertices += count * own.length;
        corners += (source.index?.count ?? count) * own.length;
    }
    const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), index = new Uint32Array(corners);
    const point = new Vector3(), facing = new Matrix3(), parts: { solid: Solid<Tone>; vertices: number }[] = [];
    let vertex = 0, corner = 0;
    for (const { source, solids: own } of sources) {
        const from = source.getAttribute('position'), normals = source.getAttribute('normal'), order = source.index;
        for (const solid of own) {
            const matrix = solidMatrix(solid);
            facing.getNormalMatrix(matrix);
            for (let i = 0; i < from.count; i += 1) {
                point.fromBufferAttribute(from, i).applyMatrix4(matrix).toArray(position, (vertex + i) * 3);
                point.fromBufferAttribute(normals, i).applyMatrix3(facing).normalize().toArray(normal, (vertex + i) * 3);
            }
            const count = order?.count ?? from.count;
            for (let i = 0; i < count; i += 1) index[corner + i] = vertex + (order ? order.getX(i) : i);
            parts.push({ solid, vertices: from.count });
            vertex += from.count;
            corner += count;
        }
        source.dispose();
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(vertices * 3), 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();
    return { geometry, parts };
}

const paint = new Color();

/** Writes every solid's colour into its vertices. */
export function paintMerged<Tone extends string>({ geometry, parts }: MergedGeometry<Tone>, tones: Readonly<Record<Tone, string>>): void {
    const colour = geometry.getAttribute('color');
    let vertex = 0;
    for (const { solid, vertices } of parts) {
        const { r, g, b } = solidColour(solid, tones, paint);
        for (const end = vertex + vertices; vertex < end; vertex += 1) colour.setXYZ(vertex, r, g, b);
    }
    colour.needsUpdate = true;
}
