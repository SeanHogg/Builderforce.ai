/**
 * The connections' words, each over the middle of its path. A word shows only where its path is long enough on the screen to
 * carry it, so a full board seen from afar is not a wall of text.
 */

import { useRef } from 'react';
import type { WorldObjectEdge } from '../../../viewSpec/worldEditing';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../anchor/stageBus';
import { screenOf, useStageFrame } from '../../interaction/project';
import { pointOn } from './edgePaths';
import { fieldCurves, type FieldObjects } from './fieldObjects';
import type { FieldPreview } from './fieldPreview';

/** A path shorter than this on the screen carries no word (px). */
const MIN_PATH_PX = 56;

export function EdgeLabels({ bus, edges, objects, preview }: { bus: StageBus; edges: readonly WorldObjectEdge[]; objects: FieldObjects; preview: FieldPreview }) {
    const els = useRef(new Map<string, HTMLSpanElement>());
    const named = edges.filter((edge) => edge.label);
    const at = useRef({ key: [] as readonly unknown[], curves: fieldCurves([], objects, preview.state) });
    useStageFrame(bus, (projector) => {
        const state = preview.state, key = [named.length, edges, objects, state.offsets, state.size];
        // The paths move only when an object does; the camera moves every frame.
        if (key.some((value, i) => value !== at.current.key[i])) at.current = { key, curves: fieldCurves(named, objects, state) };
        named.forEach((edge, i) => {
            const el = els.current.get(edge.id), curve = at.current.curves[i];
            if (!el) return;
            const middle = curve ? pointOn(curve, 0.5) : null;
            const long = curve ? Math.hypot(curve.b.x - curve.a.x, curve.b.z - curve.a.z) * U * projector.pxPerWorld >= MIN_PATH_PX : false;
            const spot = middle && long ? screenOf(projector, [middle.x * U, 0, middle.z * U]) : null;
            el.hidden = !spot;
            if (spot) el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px) translate(-50%, -50%)`;
        });
    });
    return <div className="aw-edge-labels" data-testid="aw-edge-labels">{named.map((edge) => <span key={edge.id} className="aw-edge-label" data-edge={edge.id} hidden
        ref={(el) => { if (el) els.current.set(edge.id, el); else els.current.delete(edge.id); }}>{edge.label}</span>)}</div>;
}
