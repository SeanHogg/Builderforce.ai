/**
 * Marks placed by something other than the code graph (a diagram, the inside of a board object), as the ONE stage takes them:
 * every mark is one instance of its type's batch, so a hundred of them are a handful of draw calls. Pure.
 */
import { batchesOf, typeIndex } from '../../compute/tasks/markSet';
import { draftFor, show } from '../../compute/tasks/placement/anchor';
import type { MarkType } from '../../shapes';
import { FORM_RISE, TYPE_FORM } from '../marks/forms';
import { capacityFor } from '../slots';
import { BG_TONE, toneIndex } from '../tones';
import { FLAG, type MarkPaint, type MarkSet, type Placement, type Vec3 } from '../types';

export interface SceneMark {
    key: string;
    type: MarkType;
    point: Vec3;
    /** What is written over it. */
    label: string;
    /** Its full name (the tooltip and what a screen reader says). */
    name: string;
    /** The label chip's tooltip. Absent ⇒ the name. */
    title?: string;
    tone: number;
    /** 2 is shown before 1 where labels compete for room. */
    priority: 1 | 2;
}

/** How tall a full-height mark stands. */
const MARK_HEIGHT = 24;

export interface MarkScene {
    marks: MarkSet;
    paint: MarkPaint;
    /** The placement's per-mark half: the caller adds its lines, floor, captions and camera. */
    placed: Pick<Placement, 'position' | 'scale' | 'extrude' | 'labels' | 'a11y' | 'caption'>;
    /** The tallest mark. */
    top: number;
}

export function markScene(all: readonly SceneMark[], { digest, generation, radius }: { digest: string; generation: number; radius: number }): MarkScene {
    const n = all.length;
    const type = Uint8Array.from(all, (mark) => typeIndex(mark.type));
    const draft = draftFor(n);
    const labels: Placement['labels'] = [];
    let top = 0;
    all.forEach((mark, slot) => {
        const rise = MARK_HEIGHT * FORM_RISE[TYPE_FORM[mark.type]];
        top = Math.max(top, rise);
        show(draft, slot, ...mark.point, radius, rise);
        labels.push({ slot, text: mark.label, offsetPx: [0, 0], font: 'mono', size: 11, weight: 500, anchor: 'middle',
            tone: toneIndex('text'), halo: { tone: BG_TONE, px: 3 }, priority: mark.priority, minMarkPx: 0, scale: 'screen',
            chip: { risky: false, title: mark.title ?? mark.name } });
    });
    const tone = Uint8Array.from(all, (mark) => mark.tone);
    return {
        marks: {
            generation, digest, keys: all.map(({ key }) => key), type, batches: batchesOf(type), capacity: capacityFor(n),
            slotKind: new Uint8Array(n), parentStation: new Int32Array(n).fill(-1), parentFolder: new Int32Array(n).fill(-1),
            label: all.map(({ label }) => label), tooltip: all.map(({ name }) => name), importance: new Float32Array(n).fill(1),
        },
        paint: { generation, tone, tone2: tone.slice(), fill: new Float32Array(n).fill(0.85), flags: new Uint16Array(n).fill(FLAG.SELECTABLE) },
        placed: {
            position: draft.position, scale: draft.scale, extrude: draft.extrude, labels,
            a11y: all.map(({ name }, slot) => ({ slot, label: name })), caption: { shown: n, total: n, capped: false },
        },
        top,
    };
}

/** The camera round a `width` × `depth` floor: turned a little, everything in frame, free to orbit. */
export function floorRig(width: number, depth: number, top: number, pitch: number): Placement['rig'] {
    const target: Vec3 = [width / 2, top / 2, depth / 2];
    return {
        projection: 'perspective', frame: 'fill', home: { position: [target[0], 1000, target[2]], target, up: [0, 1, 0] },
        depth: { tilt: [5, 89], orbit: true }, view: { yaw: -30, pitch, distance: 1000, fov: 38, radius: Math.hypot(width, depth, top) / 2, flatDepth: 0.03 },
    };
}
