/**
 * The marks on the stage (PRD 43 B1a rules 1, 4, 5; B3 Marks): ONE `InstancedMesh` per type batch of the MarkSet, sized
 * at the batch's capacity, created in {@link MarkLayer.setMarks} only (a new graph, or an overflow). Per instance it holds
 * two placement sets, A and B — `placeA` / `placeB` (position xyz + scale) and `extrudeAB` (extrude, order, aspect) — and the paint (tone, tone2,
 * fill, flags as one vec4). Packed because D3D11 ANGLE links at most 16 vertex attributes (instanceMatrix takes 4).
 *
 * A placement swap writes the incoming placement into the STALE set (2 ranged uploads per batch: its `place` and
 * `extrudeAB`) and flips which set is the target; the shared uniform `uT` tweens between them. Paint is one upload, made
 * only when paint changes. Framework-free (plain three.js), so the R3F stage, the measurement page and the tests drive
 * the same object.
 */

import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type ShaderMaterial } from 'three';
import { DASHED_SHAPES, MARK_TYPE_ORDER, SHAPE_OUTLINES } from '../../shapes';
import { outlineShape, TYPE_FORM } from './forms';
import { SlotTable } from '../slots';
import { uploadRange, type StageStats } from '../stats';
import { staggerAt, type StaggerClock } from '@builderforce/stage3d/kit';
import { FLAG, type MarkPaint, type MarkSet, type Placement, type SlotAppend } from '../types';
import { aspectOf, PACKED_ONE, withAspect } from './aspect';
import { markGeometry } from './geometry';
import { markMaterial, type SharedMarkUniforms } from './shader';

interface Batch {
    mesh: InstancedMesh;
    /** placeA, placeB: xyz + scale per instance. */
    place: [InstancedBufferAttribute, InstancedBufferAttribute];
    /**
     * extrude A in x, B in y, in z the instance's place in the placement's entry order (the 45 ms stagger counts across
     * every batch), and in w the footprint aspects of A and B (`Placement.aspect`, `aspect.ts`) — packed so a placement swap
     * stays at the same uploads and the program under the 16-attribute cap.
     */
    extrude: InstancedBufferAttribute;
    paint: InstancedBufferAttribute;
}

/** Floats per instance in `extrudeAB`: extrude A, extrude B, entry order, and the A/B footprint aspects packed (`aspect.ts`). */
const EX = 4;

/**
 * Each instance's entry order for `p`'s tween, per batch: the marks `p` shows counted across EVERY batch, so the 45 ms
 * stagger runs mark after mark through the whole placement (a hidden mark shares the next shown one's place: it is not drawn).
 */
function entryOrder(p: Pick<Placement, 'scale'>, table: SlotTable): Float32Array[] {
    let k = 0;
    return table.batchSlots.map((slots, bi) => {
        const count = table.batchCount[bi]!, out = new Float32Array(count);
        for (let i = 0; i < count; i++) { out[i] = k; if ((p.scale[slots[i]!] ?? 0) > 0) k++; }
        return out;
    });
}

const dynamic = (capacity: number, itemSize: number): InstancedBufferAttribute =>
    new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize).setUsage(DynamicDrawUsage);

export class MarkLayer {
    readonly group = new Group();
    private batches: Batch[] = [];
    private table: SlotTable | null = null;
    /** Which set holds the current target: 0 = A, 1 = B. */
    private target: 0 | 1 = 1;
    private placed = false;

    constructor(private readonly stats: StageStats, private readonly uniforms: SharedMarkUniforms) {}

    get slots(): SlotTable | null { return this.table; }

    /** Builds one mesh per batch: the ONLY place a mark mesh is created. */
    setMarks(set: MarkSet): void {
        this.dispose();
        const table = new SlotTable(set);
        this.table = table;
        this.forest = set;
        this.appendedParent.clear();
        this.batches = set.batches.map((b, bi) => {
            const capacity = table.batchCapacity(bi);
            const type = MARK_TYPE_ORDER[b.type] ?? 'external';
            const shape = outlineShape(type);
            const geometry = markGeometry(shape);
            const batch = { place: [dynamic(capacity, 4), dynamic(capacity, 4)] as [InstancedBufferAttribute, InstancedBufferAttribute], extrude: dynamic(capacity, EX), paint: dynamic(capacity, 4) };
            geometry.setAttribute('placeA', batch.place[0]);
            geometry.setAttribute('placeB', batch.place[1]);
            geometry.setAttribute('extrudeAB', batch.extrude);
            geometry.setAttribute('paint', batch.paint);
            const mesh = new InstancedMesh(geometry, markMaterial(this.uniforms, SHAPE_OUTLINES[shape], DASHED_SHAPES.has(shape), TYPE_FORM[type]), capacity);
            this.stats.meshesCreated++;
            mesh.count = table.batchCount[bi]!;
            mesh.frustumCulled = false;
            mesh.renderOrder = 2;
            mesh.name = `marks:${shape}`;
            this.group.add(mesh);
            return { mesh, ...batch };
        });
        this.placed = false;
        this.target = 1;
    }

    /** The forest of the MarkSet the meshes were built from (an overflow rebuild's includes the appended slots). */
    private forest: Pick<MarkSet, 'parentStation' | 'parentFolder'> | null = null;
    /** Appended runs since: their parents, by slot. */
    private readonly appendedParent = new Map<number, number>();

    private parentOf(s: number): number {
        const f = this.forest;
        if (f && s < f.parentStation.length) return f.parentStation[s]! >= 0 ? f.parentStation[s]! : f.parentFolder[s]!;
        return this.appendedParent.get(s) ?? -1;
    }

    /** The slots lit while the rest fade (the code on screen); null: no fade. Checked against the slot itself, appended ones included. */
    private fade: ReadonlySet<number> | null = null;
    private lastPaint: MarkPaint | null = null;
    /** The placement's ghosts (`Placement.ghost`): their paint flag gets `FLAG.GHOST`. */
    private ghost: Uint8Array | null = null;

    /** Fades every mark outside `lit` (the paint's DIM flag on top of its own); null puts the paint back as it was. */
    setFade(lit: ReadonlySet<number> | null): void {
        this.fade = lit;
        if (this.lastPaint) this.setPaint(this.lastPaint);
    }

    setPaint(paint: MarkPaint): void {
        this.lastPaint = paint;
        const table = this.table;
        if (!table) return;
        this.batches.forEach((b, bi) => {
            const slots = table.batchSlots[bi]!, count = table.batchCount[bi]!;
            const out = b.paint.array as Float32Array;
            for (let i = 0; i < count; i++) {
                let s = slots[i]!;
                const faded = this.fade !== null && !this.fade.has(s);
                const ghosted = this.ghost?.[s] ? FLAG.GHOST : 0;
                // An appended slot (a drilled symbol) the paint predates is painted like its station (else folder);
                // one with neither, held since an append, keeps what it has.
                if (s >= paint.tone.length) {
                    const parent = this.parentOf(s);
                    if (parent < 0 || parent >= paint.tone.length) continue;
                    s = parent;
                }
                out[i * 4] = paint.tone[s] ?? 0; out[i * 4 + 1] = paint.tone2[s] ?? 0; out[i * 4 + 2] = paint.fill[s] ?? 0; out[i * 4 + 3] = (paint.flags[s] ?? 0) | (faded ? FLAG.DIM : 0) | ghosted;
            }
            uploadRange(this.stats, b.paint, 0, count, bi);
        });
    }

    /**
     * Writes `p` into the stale set and makes it the target; returns the `uFlip` value to tween with. The first placement
     * fills both sets (there is nothing to tween from).
     *
     * `midTween` (the eased `uT` of a tween still running): a placement replacing one mid-flight. The marks are baked
     * where they are NOW — the stale set gets the current mix — and `p` goes into the target set, so the next tween
     * continues from the marks' on-screen positions instead of snapping to the old target first. 3 uploads per batch.
     */
    setPlacement(p: Placement, midTween?: number, stagger?: StaggerClock): number {
        const table = this.table;
        if (!table) return this.target === 1 ? 0 : 1;
        this.ghost = p.ghost ?? null;
        if (this.lastPaint) this.setPaint(this.lastPaint);
        if (this.placed && midTween !== undefined && midTween < 1) return this.retarget(p, midTween, table, stagger);
        const into: 0 | 1 = this.placed ? (this.target === 1 ? 0 : 1) : 1;
        const writeSets: Array<0 | 1> = this.placed ? [into] : [0, 1];
        const order = entryOrder(p, table);
        this.batches.forEach((b, bi) => {
            const slots = table.batchSlots[bi]!, count = table.batchCount[bi]!;
            const extrude = b.extrude.array as Float32Array;
            for (const w of writeSets) {
                const place = b.place[w].array as Float32Array;
                for (let i = 0; i < count; i++) {
                    const s = slots[i]!;
                    place[i * 4] = p.position[s * 3]!; place[i * 4 + 1] = p.position[s * 3 + 1]!; place[i * 4 + 2] = p.position[s * 3 + 2]!;
                    place[i * 4 + 3] = p.scale[s]!;
                    extrude[i * EX + w] = p.extrude[s]!;
                    extrude[i * EX + 3] = withAspect(extrude[i * EX + 3]!, w, p.aspect?.[s] ?? 1);
                }
                uploadRange(this.stats, b.place[w], 0, count, bi);
            }
            for (let i = 0; i < count; i++) extrude[i * EX + 2] = order[bi]![i]!;
            uploadRange(this.stats, b.extrude, 0, count, bi);
        });
        for (const w of writeSets) { this.setFloor(w, p.minMarkPx ?? 0); this.setLift(w, p); }
        this.placed = true;
        this.target = into;
        // uFlip = 0 tweens A → B (target B); 1 tweens B → A (target A).
        return into === 1 ? 0 : 1;
    }

    /**
     * Mid-tween replacement: stale ← mix(stale, target, t) (where the marks are), target ← `p`; the target set stays.
     * `stagger`: the running tween's clock — each instance bakes at its OWN eased progress (`staggerAt`, the shader's).
     */
    private retarget(p: Placement, tAll: number, table: SlotTable, stagger?: StaggerClock): number {
        const to = this.target, from: 0 | 1 = to === 1 ? 0 : 1;
        const order = entryOrder(p, table);
        this.batches.forEach((b, bi) => {
            const slots = table.batchSlots[bi]!, count = table.batchCount[bi]!;
            const a = b.place[from].array as Float32Array, z = b.place[to].array as Float32Array, ex = b.extrude.array as Float32Array;
            for (let i = 0; i < count; i++) {
                // The bake reads the RUNNING tween's order (z), then the slot takes `p`'s.
                const t = stagger ? staggerAt(stagger, ex[i * EX + 2]!) : tAll;
                for (let c = 0; c < 4; c++) a[i * 4 + c] = a[i * 4 + c]! + (z[i * 4 + c]! - a[i * 4 + c]!) * t;
                ex[i * EX + from] = ex[i * EX + from]! + (ex[i * EX + to]! - ex[i * EX + from]!) * t;
                const s = slots[i]!;
                z[i * 4] = p.position[s * 3]!; z[i * 4 + 1] = p.position[s * 3 + 1]!; z[i * 4 + 2] = p.position[s * 3 + 2]!;
                z[i * 4 + 3] = p.scale[s]!;
                ex[i * EX + to] = p.extrude[s]!;
                ex[i * EX + 2] = order[bi]![i]!;
                const was = ex[i * EX + 3]!, aFrom = aspectOf(was, from), aTo = aspectOf(was, to);
                ex[i * EX + 3] = withAspect(withAspect(was, from, aFrom + (aTo - aFrom) * t), to, p.aspect?.[s] ?? 1);
            }
            uploadRange(this.stats, b.place[from], 0, count, bi);
            uploadRange(this.stats, b.place[to], 0, count, bi);
            uploadRange(this.stats, b.extrude, 0, count, bi);
        });
        // The floor bakes like the sets: the stale set's becomes the blend reached at `t`, the target takes `p`'s. (One
        // value per set: a mark only one of the old sets showed bakes with the blended floor, not its own partial one.)
        const floors = this.uniforms.uMinMarkPx.value, fa = floors.getComponent(from), fz = floors.getComponent(to);
        this.setFloor(from, fa + (fz - fa) * tAll);
        this.setFloor(to, p.minMarkPx ?? 0);
        // The baked set keeps the lift of the placement it was heading to; the target takes `p`'s.
        const lifts = this.uniforms.uLiftDepth.value;
        lifts.setComponent(from, lifts.getComponent(to));
        this.setLift(to, p);
        return to === 1 ? 0 : 1;
    }

    /** Set `w`'s drawn floor (CSS px across): the shader's `uMinMarkPx`, A in x, B in y. */
    private setFloor(w: 0 | 1, px: number): void { this.uniforms.uMinMarkPx.value.setComponent(w, px); }

    /** Set `w`'s height mode (`Placement.liftWithDepth`): the shader's `uLiftDepth`, A in x, B in y. */
    private setLift(w: 0 | 1, p: Placement): void { this.uniforms.uLiftDepth.value.setComponent(w, p.liftWithDepth ? 1 : 0); }

    /**
     * Appends a placement's run of slots into the batches' headroom (B1a rule 1: a drill appends, ranged; no mesh is
     * created). Each new instance starts where its station or folder stands in `from` (the placement on screen) at scale
     * 0, painted like it, so the next placement grows it out of its parent. False on overflow: the caller rebuilds.
     */
    append(run: SlotAppend, from: Placement | null): boolean {
        const table = this.table;
        if (!table) return false;
        const before = table.batchCount.slice();
        if (!table.appendRun(run)) return false;
        const set = this.target;
        this.batches.forEach((b, bi) => {
            const start = before[bi]!, count = table.batchCount[bi]! - start;
            if (count <= 0) return;
            const place = b.place[set].array as Float32Array, other = b.place[set === 1 ? 0 : 1].array as Float32Array;
            const extrude = b.extrude.array as Float32Array, paint = b.paint.array as Float32Array;
            for (let i = start; i < start + count; i++) {
                const k = table.batchSlots[bi]![i]! - run.base;
                const parent = run.parentStation[k]! >= 0 ? run.parentStation[k]! : run.parentFolder[k]!;
                this.appendedParent.set(run.base + k, parent);
                for (let c = 0; c < 3; c++) place[i * 4 + c] = other[i * 4 + c] = parent >= 0 && from ? from.position[parent * 3 + c] ?? 0 : 0;
                place[i * 4 + 3] = other[i * 4 + 3] = 0;
                extrude[i * EX] = extrude[i * EX + 1] = extrude[i * EX + 2] = 0;
                extrude[i * EX + 3] = PACKED_ONE;
                const pb = parent >= 0 ? table.batchOf[parent]! : -1;
                if (pb >= 0) for (let c = 0; c < 4; c++) paint[i * 4 + c] = (this.batches[pb]!.paint.array as Float32Array)[table.instanceOf[parent]! * 4 + c]!;
            }
            uploadRange(this.stats, b.place[0], start, count, bi);
            uploadRange(this.stats, b.place[1], start, count, bi);
            uploadRange(this.stats, b.extrude, start, count, bi);
            uploadRange(this.stats, b.paint, start, count, bi);
            b.mesh.count = table.batchCount[bi]!;
        });
        return true;
    }

    /**
     * The hovered slot, as an emissive accent tint: each batch's `uHoverInst` names the ONE instance to tint (-1 none) — a
     * uniform, never a paint attribute, so a hover touches no mark data. Returns true when the tint changed.
     */
    setHover(slot: number): boolean {
        const table = this.table;
        if (!table) return false;
        const bi = slot >= 0 && slot < table.batchOf.length ? table.batchOf[slot]! : -1;
        const inst = bi >= 0 ? table.instanceOf[slot]! : -1;
        let changed = false;
        this.batches.forEach((b, i) => {
            const u = (b.mesh.material as ShaderMaterial).uniforms.uHoverInst!, next = i === bi ? inst : -1;
            if (u.value !== next) { u.value = next; changed = true; }
        });
        return changed;
    }

    /** The meshes, for the renderer spy and the draw-call count. */
    get meshes(): readonly InstancedMesh[] { return this.batches.map((b) => b.mesh); }

    dispose(): void {
        for (const b of this.batches) {
            this.group.remove(b.mesh);
            b.mesh.geometry.dispose();
            (b.mesh.material as ShaderMaterial).dispose();
        }
        this.batches = [];
        this.table = null;
    }
}
