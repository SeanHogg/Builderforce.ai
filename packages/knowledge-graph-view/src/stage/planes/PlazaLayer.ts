/**
 * The world's plaza (the design's raised disc, M:1546): each `disc` plane of a placement is a lit, shadow-receiving
 * 64-segment cylinder from the ground up to the plane's height, in its palette tone — one instanced draw, preallocated at
 * mount. It replaces the unlit, depth-less backdrop disc the plane quads used to discard into a circle.
 */

import { Color, CylinderGeometry, Matrix4, InstancedMesh, SRGBColorSpace, type IUniform, type Vector3 } from 'three';
import { worldMaterial } from '../world/worldMaterial';
import type { StageStats } from '../stats';
import type { PlaneSpec } from '../types';

/** Discs preallocated at mount: the world has one plaza. */
export const PLAZA_CAPACITY = 4;
const SEGMENTS = 64;

export class PlazaLayer {
    readonly mesh: InstancedMesh;
    private readonly tones = new Float32Array(PLAZA_CAPACITY).fill(-1);
    private readonly tinted = Array.from({ length: PLAZA_CAPACITY }, () => new Color(Number.NaN, Number.NaN, Number.NaN));
    private readonly scratch = { matrix: new Matrix4(), color: new Color() };

    constructor(stats: StageStats, private readonly palette: IUniform<Vector3[]>) {
        this.mesh = new InstancedMesh(new CylinderGeometry(0.5, 0.5, 1, SEGMENTS), worldMaterial(), PLAZA_CAPACITY);
        stats.meshesCreated++;
        this.mesh.name = 'plaza';
        this.mesh.receiveShadow = true;
        this.mesh.castShadow = false;
        this.mesh.frustumCulled = false;
        this.mesh.count = 0;
        // The colour attribute exists from the start, so the first tint never recompiles the program.
        for (let i = 0; i < PLAZA_CAPACITY; i++) this.mesh.setColorAt(i, this.scratch.color.setRGB(1, 1, 1));
        // A theme flip rewrites the palette in place: the tint follows it at draw time, uploading only on a change.
        this.mesh.onBeforeRender = () => this.tint();
    }

    set(discs: readonly PlaneSpec[]): void {
        if (discs.length > PLAZA_CAPACITY) console.warn(`stage: ${discs.length} plaza discs; drawing the first ${PLAZA_CAPACITY}`);
        const shown = discs.slice(0, PLAZA_CAPACITY);
        shown.forEach((disc, i) => {
            const top = Math.max(disc.min[1], disc.max[1], 1e-3);
            this.scratch.matrix.makeScale(Math.abs(disc.max[0] - disc.min[0]), top, Math.abs(disc.max[2] - disc.min[2]))
                .setPosition((disc.min[0] + disc.max[0]) / 2, top / 2, (disc.min[2] + disc.max[2]) / 2);
            this.mesh.setMatrixAt(i, this.scratch.matrix);
            this.tones[i] = disc.tone;
            this.tinted[i]!.setRGB(Number.NaN, Number.NaN, Number.NaN);
        });
        this.mesh.count = shown.length;
        this.mesh.instanceMatrix.needsUpdate = true;
    }

    /** Copies each disc's palette tone (sRGB) into its instance colour; true when anything changed. */
    tint(): boolean {
        let changed = false;
        for (let i = 0; i < this.mesh.count; i++) {
            const tone = this.palette.value[this.tones[i]!];
            if (!tone) continue;
            const color = this.scratch.color.setRGB(tone.x, tone.y, tone.z, SRGBColorSpace);
            if (color.equals(this.tinted[i]!)) continue;
            this.tinted[i]!.copy(color);
            this.mesh.setColorAt(i, color);
            changed = true;
        }
        if (changed && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        return changed;
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as { dispose(): void }).dispose();
        this.mesh.dispose();
    }
}
