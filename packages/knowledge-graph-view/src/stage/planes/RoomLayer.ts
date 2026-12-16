/**
 * The FLOOR PLATE of a level (the design's room): a lit slab under the shapes that stand on it, tinted by its tone (the
 * floor at the top level, the room inside a shape), its edges outlined in the plate's `edge` tone (the lit accent, the
 * warn tone when the room is risky, or `--stage-border` on a code-city storey). ONE instanced box mesh plus ONE instanced
 * edge-line mesh, both preallocated at mount (a level change creates none); a placement writes `PlaneSpec`s of kind `room`
 * — `min[1]` the plate's underside, `max[1]` its top face. Depth-tested and written (shapes stand ON it, their contact
 * shadows land on its top), drawn first, under the world fog (`lighting.ts`).
 *
 * A box may carry a TINT (who changed a storey, a finding, the blueprint state: the mockup's emissive, M:3736-3743), which
 * pulses while it lasts, and a DIM (a floor that is not the selected one, mockup .12): a dimmed box is drawn see-through by a
 * second instanced mesh over the same buffers (blended, no depth write, so it never hides what stands behind it), each box
 * mesh collapsing the other's boxes. The edges are drawn at {@link ROOM_EDGE_OPACITY} (mockup `EdgesGeometry` .55), times
 * a dimmed box's opacity. A new scene RISES: its boxes grow
 * from the ground (the exploded interior's floors stack apart, `interiorSpread`). Reduced motion holds pulses still and
 * lands the rise at once. While anything moves, {@link roomsAnimating} asks the renderer for frames.
 */

import {
    BoxGeometry, DoubleSide, DynamicDrawUsage, EdgesGeometry, Float32BufferAttribute, GLSL3, Group, InstancedBufferAttribute,
    InstancedBufferGeometry, InstancedMesh, LineSegments, ShaderMaterial, Vector3, type IUniform, type Object3D, type WebGLRenderer,
} from 'three';
import { interiorSpread } from '@builderforce/agent-world/placement';
import { prefersReducedMotion } from '../../environment';
import { readWorldColors, type WorldColors } from '../../scene/themeColors';
import { FOG_FRAGMENT_GLSL, FOG_VERTEX_GLSL, LIGHT_GLSL, fogUniforms } from '../lighting';
import { writeShaderTones } from '../shaderTones';
import { PALETTE_SIZE, WORLD_TONE_ORDER } from '../tones';
import { uploadRange, type StageStats } from '../stats';
import type { PlaneSpec } from '../types';

/** Rooms preallocated at mount: one per drawn level (a level change swaps the one). */
export const ROOM_CAPACITY = 8;

/** The name of a RoomLayer's group, so the renderer can find it under the plane layer ({@link roomsAnimating}). */
export const ROOM_LAYER_NAME = 'rooms:layer';

/** The opacity of a box's edge lines (the mockup's storey `EdgesGeometry`, M:3582: `opacity: .55`). */
export const ROOM_EDGE_OPACITY = 0.55;

const VERTEX = /* glsl */ `
in vec4 aRect;   // min x, min z, max x, max z
in vec4 aRoom;   // underside y, top y, tone, edge tone
in vec4 aLook;   // tint tone (-1 none), tint strength, tint pulses (0/1), dim (opacity 0..1)
uniform vec3 uPalette[${PALETTE_SIZE}];
uniform vec3 uWorld[${WORLD_TONE_ORDER.length}];
uniform float uEdges;
uniform float uDim;      // box meshes: 0 draws the solid boxes, 1 the dimmed ones (each collapses the other's)
uniform float uHeight;
uniform float uRise;
uniform float uTime;
uniform float uMotion;
out vec3 vColor;
out float vAlpha;
${LIGHT_GLSL}
${FOG_VERTEX_GLSL}
// A tone past the mark palette is a World tone (a site's roof, an agent's colour: stage/tones.ts worldToneIndex).
vec3 tone(float t) {
    return t >= ${PALETTE_SIZE}.0 ? uWorld[int(t - ${PALETTE_SIZE}.0 + 0.5)] : uPalette[int(t + 0.5)];
}
void main() {
    vec3 unit = uEdges > 0.5 ? position : position + 0.5;   // an edge vertex is already 0..1; a box vertex is -.5..+.5
    if (aRoom.z < 0.0 && uEdges < 0.5) unit = vec3(0.0); // wireframe storeys draw only their edges
    float opacity = clamp(aLook.w, 0.0, 1.0);
    if (uEdges < 0.5 && (opacity < 0.999) != (uDim > 0.5)) unit = vec3(0.0); // the other box mesh draws this one
    vec3 p = vec3(mix(aRect.x, aRect.z, unit.x), mix(aRoom.x, aRoom.y, unit.y), mix(aRect.y, aRect.w, unit.z));
    p.y *= uHeight * uRise;
    vec3 n = uEdges > 0.5 ? vec3(0.0, 1.0, 0.0) : normal;
    vec3 c = uEdges > 0.5 ? tone(aRoom.w) : tone(max(0.0, aRoom.z)) * clamp(stageLight(n), 0.0, 1.0);
    if (aLook.x >= 0.0 && uEdges < 0.5) {
        float s = aLook.y * (1.0 + 0.4 * sin(uTime * 6.0) * aLook.z * uMotion);
        c = mix(c, tone(aLook.x), clamp(s, 0.0, 1.0));
    }
    vColor = c;
    vAlpha = uEdges > 0.5 ? ${ROOM_EDGE_OPACITY.toFixed(2)} * opacity : opacity;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    stageFogDepth(mv);
}`;

const FRAGMENT = /* glsl */ `
precision highp float;
in vec3 vColor;
in float vAlpha;
${FOG_FRAGMENT_GLSL}
out vec4 fragColor;
void main() { fragColor = vec4(stageFog(vColor), vAlpha); }`;

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** A scene's identity for the rise: its first box and its extent on the ground. A height or tilt change keeps it. */
function sceneKey(rooms: readonly PlaneSpec[]): string {
    if (!rooms.length) return '';
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const p of rooms) {
        x0 = Math.min(x0, p.min[0], p.max[0]); x1 = Math.max(x1, p.min[0], p.max[0]);
        z0 = Math.min(z0, p.min[2], p.max[2]); z1 = Math.max(z1, p.min[2], p.max[2]);
    }
    const f = rooms[0]!;
    return [f.min[0], f.min[2], f.max[0], f.max[2], x0, z0, x1, z1].map((v) => v.toFixed(3)).join(',');
}

export class RoomLayer {
    readonly group = new Group();
    private readonly rect: InstancedBufferAttribute;
    private readonly room: InstancedBufferAttribute;
    private readonly look: InstancedBufferAttribute;
    private readonly box: InstancedMesh;
    /** The dimmed boxes: the same buffers, drawn blended after the solid ones. */
    private readonly dimBox: InstancedMesh;
    private readonly edges: LineSegments;
    private readonly edgeGeometry: InstancedBufferGeometry;
    private readonly height = { value: 1 };
    private readonly rise = { value: 1 };
    private readonly time = { value: 0 };
    private readonly motion = { value: 1 };
    /** The World tones (WORLD_TONE_ORDER) as sRGB; re-read from the canvas whenever the mark palette changes (a theme flip). */
    private readonly world = { value: WORLD_TONE_ORDER.map(() => new Vector3(0.5, 0.5, 0.5)) };
    private paletteKey = Number.NaN;
    private readonly materials: ShaderMaterial[] = [];
    private scene = '';
    private riseFrom = -Infinity;
    private pulses = false;

    constructor(private readonly stats: StageStats, private readonly palette: IUniform<Vector3[]>, readonly capacity = ROOM_CAPACITY) {
        this.rect = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
        this.room = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
        this.look = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
        // A solid box writes depth (shapes stand ON it); a dimmed box and every edge blend over what is drawn, writing none.
        const material = (edges: number, dim = 0): ShaderMaterial => {
            const blended = edges > 0 || dim > 0;
            const m = new ShaderMaterial({
                glslVersion: GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: DoubleSide, fog: true,
                transparent: blended, depthWrite: !blended,
                uniforms: {
                    uHeight: this.height, uRise: this.rise, uTime: this.time, uMotion: this.motion, uPalette: palette, uWorld: this.world,
                    uEdges: { value: edges }, uDim: { value: dim }, ...fogUniforms(),
                },
            });
            this.materials.push(m);
            return m;
        };
        const src = new BoxGeometry(1, 1, 1);
        const boxGeometry = new InstancedBufferGeometry();
        boxGeometry.setIndex(src.getIndex());
        boxGeometry.setAttribute('position', src.getAttribute('position'));
        boxGeometry.setAttribute('normal', src.getAttribute('normal'));
        boxGeometry.setAttribute('aRect', this.rect);
        boxGeometry.setAttribute('aRoom', this.room);
        boxGeometry.setAttribute('aLook', this.look);
        this.box = new InstancedMesh(boxGeometry, material(0), capacity);
        this.box.count = 0;
        this.box.frustumCulled = false;
        this.box.renderOrder = -1;
        this.box.name = 'rooms';
        // The clock advances only on frames the renderer draws: it asks for them while `animating` (roomsAnimating).
        this.box.onBeforeRender = (renderer) => { this.refreshWorldTones(renderer); this.advance(now()); };
        stats.meshesCreated++;
        this.dimBox = new InstancedMesh(boxGeometry, material(0, 1), capacity);
        this.dimBox.count = 0;
        this.dimBox.frustumCulled = false;
        this.dimBox.renderOrder = -1;
        this.dimBox.name = 'rooms:dim';
        stats.meshesCreated++;
        // The 12 edges of the unit box (0..1), drawn once per room.
        const unit = new EdgesGeometry(new BoxGeometry(1, 1, 1)).translate(0.5, 0.5, 0.5);
        this.edgeGeometry = new InstancedBufferGeometry();
        this.edgeGeometry.setAttribute('position', unit.getAttribute('position'));
        this.edgeGeometry.setAttribute('normal', new Float32BufferAttribute(new Float32Array(unit.getAttribute('position').count * 3), 3));
        this.edgeGeometry.setAttribute('aRect', this.rect);
        this.edgeGeometry.setAttribute('aRoom', this.room);
        this.edgeGeometry.setAttribute('aLook', this.look);
        this.edgeGeometry.instanceCount = 0;
        this.edges = new LineSegments(this.edgeGeometry, material(1));
        this.edges.frustumCulled = false;
        this.edges.renderOrder = -1;
        this.edges.name = 'rooms:edges';
        stats.meshesCreated++;
        this.group.name = ROOM_LAYER_NAME;
        this.group.userData.animating = () => this.animating;
        this.group.add(this.box, this.edges, this.dimBox);
    }

    set(rooms: readonly PlaneSpec[], at = now()): void {
        const r = this.rect.array as Float32Array, q = this.room.array as Float32Array, l = this.look.array as Float32Array;
        let pulses = false;
        rooms.forEach((p, i) => {
            r[i * 4] = Math.min(p.min[0], p.max[0]); r[i * 4 + 1] = Math.min(p.min[2], p.max[2]);
            r[i * 4 + 2] = Math.max(p.min[0], p.max[0]); r[i * 4 + 3] = Math.max(p.min[2], p.max[2]);
            q[i * 4] = Math.min(p.min[1], p.max[1]); q[i * 4 + 1] = Math.max(p.min[1], p.max[1]); q[i * 4 + 2] = p.wireframe ? -1 : p.tone; q[i * 4 + 3] = p.edge ?? p.tone;
            l[i * 4] = p.tint ? p.tint.tone : -1; l[i * 4 + 1] = p.tint?.strength ?? 0; l[i * 4 + 2] = p.tint?.pulse ? 1 : 0;
            l[i * 4 + 3] = p.dim ?? 1;
            pulses ||= !!p.tint?.pulse;
        });
        uploadRange(this.stats, this.rect, 0, rooms.length);
        uploadRange(this.stats, this.room, 0, rooms.length);
        uploadRange(this.stats, this.look, 0, rooms.length);
        this.box.count = rooms.length;
        this.dimBox.count = rooms.length;
        this.edgeGeometry.instanceCount = rooms.length;
        this.pulses = pulses;
        const key = sceneKey(rooms);
        // A new scene (another building, the city after a building) rises; the same scene re-placed (height, a floor) does not.
        if (key !== this.scene) { this.riseFrom = this.scene ? at : -Infinity; this.scene = key; }
        this.advance(at);
    }

    /** Writes the World tones (a theme reading of `WORLD_TOKENS`) the plates paint site roofs and editors in. */
    setWorldColors(colors: Partial<WorldColors>): void {
        writeShaderTones(WORLD_TONE_ORDER, colors, this.world.value);
    }

    /**
     * Re-reads the World tones from the canvas when the mark palette has changed since the last read: the renderer rewrites
     * that palette on every theme flip, so the World tones flip with it without a second theme watcher.
     */
    private refreshWorldTones(renderer: WebGLRenderer): void {
        let key = 0;
        this.palette.value.forEach((v, i) => { key += (v.x + v.y * 3 + v.z * 7) * (i + 1); });
        if (key === this.paletteKey || typeof getComputedStyle !== 'function') return;
        this.paletteKey = key;
        this.setWorldColors(readWorldColors(renderer.domElement));
    }

    /** Moves the clock to `at` (ms): the rise's progress and the pulse phase. */
    advance(at: number): void {
        const reduced = prefersReducedMotion();
        this.motion.value = reduced ? 0 : 1;
        this.rise.value = interiorSpread(at - this.riseFrom, reduced);
        if (!reduced) this.time.value = at / 1000;
    }

    /** Something here moves (a rise in progress, a pulsing tint) and wants frames; never under reduced motion. */
    get animating(): boolean {
        if (prefersReducedMotion()) return false;
        return this.rise.value < 1 || (this.pulses && this.box.count > 0);
    }

    /** The rise's progress, 0 (flat) … 1 (standing). */
    get rising(): number { return this.rise.value; }

    set heightFactor(factor: number) { this.height.value = factor; }

    get count(): number { return this.box.count; }

    dispose(): void {
        this.group.remove(this.box, this.edges, this.dimBox);
        this.box.dispose();
        this.dimBox.dispose();
        this.box.geometry.dispose();
        this.edgeGeometry.dispose();
        for (const m of this.materials) m.dispose();
    }
}

/** Whether a RoomLayer under `root` (the plane layer's group) is moving and needs frames. */
export function roomsAnimating(root: Object3D): boolean {
    const layer = root.getObjectByName(ROOM_LAYER_NAME);
    const animating = layer?.userData.animating as (() => boolean) | undefined;
    return animating?.() ?? false;
}
