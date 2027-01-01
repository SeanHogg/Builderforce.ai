/**
 * The field's lines: every connection as ONE geometry, and over it the outlines of what is selected and of what a gesture is
 * doing (an object about to be put down, a size, a connection looking for its end, the pen's mark).
 */

import type { WorldEditing } from '../../../viewSpec/worldEditing';
import type { FieldObjects } from './fieldObjects';
import { fieldCurves } from './fieldObjects';
import { drawEdge } from './edgePaths';
import { previewRect, type FieldPreview, type FieldPreviewState } from './fieldPreview';
import { toneOf, type Ribbons, type Tone } from './ribbons';
import { useRibbonMesh } from './useRibbonMesh';

const EDGE_Y = 0.065, EDGE_HALF = 0.045, STRONG_HALF = 0.09, EDGE_ORDER = 1;
const OUTLINE_Y = 0.12, OUTLINE_HALF = 0.05, OUTLINE_ORDER = 4;
/** What somebody else selected lies under this person's own outlines. */
export const PERSON_ORDER = 3;
/** A connection that is not being read recedes; an object that is, is ringed. */
const FAINT = 0.3, MARKED = 0.5;

export function outlineObjects(ribbons: Ribbons, ids: readonly string[], objects: FieldObjects, state: FieldPreviewState, tone: Tone): void {
    for (const id of ids) {
        const object = objects.get(id);
        if (object) ribbons.outline(previewRect(id, object.at, state), OUTLINE_HALF, OUTLINE_Y, tone);
    }
}

export function FieldEdges({ edges, objects, preview, colour, strong }: {
    edges: WorldEditing['edges']; objects: FieldObjects; preview: FieldPreview; colour: string; strong: string;
}) {
    const mesh = useRibbonMesh((ribbons) => {
        const plain = toneOf(colour, 0.9), heavy = toneOf(strong), faint = toneOf(colour, FAINT);
        fieldCurves(edges, objects, preview.state).forEach((curve, i) => {
            const edge = edges[i]!;
            if (curve) drawEdge(ribbons, curve, edge.strong ? STRONG_HALF : EDGE_HALF, EDGE_Y, edge.strong ? heavy : edge.faint ? faint : plain, edge);
        });
    }, [edges, objects, colour, strong], EDGE_ORDER, preview);
    return <primitive object={mesh} />;
}

export function FieldOutlines({ editing, objects, preview, focus, blocked }: {
    editing: WorldEditing; objects: FieldObjects; preview: FieldPreview; focus: string; blocked: string;
}) {
    const { selected, marked, pen } = editing;
    const mesh = useRibbonMesh((ribbons) => {
        const state = preview.state, tone = toneOf(focus);
        // Drawn again on every step of a gesture, and both lists can be the whole board.
        const ringed = new Set(selected);
        if (marked) outlineObjects(ribbons, marked.filter((id) => !ringed.has(id)), objects, state, toneOf(focus, MARKED));
        outlineObjects(ribbons, selected, objects, state, tone);
        if (state.ghost) ribbons.outline(state.ghost, OUTLINE_HALF * 1.5, OUTLINE_Y, tone);
        if (state.line) ribbons.strip([state.line.from, state.line.to], STRONG_HALF, OUTLINE_Y, state.line.allowed ? tone : toneOf(blocked));
        if (state.mark && pen) ribbons.strip(state.mark, pen.width / 2, OUTLINE_Y, toneOf(pen.colour, pen.opacity));
    }, [selected, marked, objects, focus, blocked, pen], OUTLINE_ORDER, preview);
    return <primitive object={mesh} />;
}
