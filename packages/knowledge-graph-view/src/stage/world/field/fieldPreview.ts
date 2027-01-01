/**
 * What a gesture on the field shows before anything is written: objects on their way (offsets), a size being dragged, a connection
 * looking for its other end, the outline of an object about to be put down, the pen's mark, the selecting box. One small store
 * per stage bus, outside React: a pointer move repaints the field's own geometry and never commits a render.
 */

import type { StageBus } from '../../anchor/stageBus';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { GroundPoint } from './ribbons';

export interface FieldPreviewState {
    /** How far each object on the move is from where it stands, design units. */
    offsets: ReadonlyMap<string, GroundPoint> | null;
    /** `x` and `z`: the centre the size is shown round. Absent ⇒ the far-left corner stays still. */
    size: { id: string; width: number; depth: number; x?: number; z?: number } | null;
    line: { from: GroundPoint; to: GroundPoint; allowed: boolean } | null;
    ghost: GroundRect | null;
    mark: readonly GroundPoint[] | null;
    /** The selecting box, px in the stage's box. */
    box: { left: number; top: number; width: number; height: number } | null;
}

const NONE: FieldPreviewState = { offsets: null, size: null, line: null, ghost: null, mark: null, box: null };

export class FieldPreview {
    state: FieldPreviewState = NONE;
    private readonly fns = new Set<() => void>();
    constructor(private readonly repaint: () => void) {}

    set(patch: Partial<FieldPreviewState>): void { this.show({ ...this.state, ...patch }); }

    clear(): void { if (this.state !== NONE) this.show(NONE); }

    private show(state: FieldPreviewState): void {
        this.state = state;
        for (const fn of this.fns) fn();
        this.repaint();
    }

    subscribe(fn: () => void): () => void {
        this.fns.add(fn);
        return () => { this.fns.delete(fn); };
    }
}

const PREVIEWS = new WeakMap<StageBus, FieldPreview>();

export function fieldPreviewOf(bus: StageBus): FieldPreview {
    let preview = PREVIEWS.get(bus);
    if (!preview) { preview = new FieldPreview(() => bus.invalidate()); PREVIEWS.set(bus, preview); }
    return preview;
}

/** Where an object shows now: where it stands, moved and sized by the gesture on it. */
export function previewRect(id: string, at: GroundRect, state: Pick<FieldPreviewState, 'offsets' | 'size'>): GroundRect {
    const by = state.offsets?.get(id);
    const size = state.size?.id === id ? state.size : null;
    if (!by && !size) return at;
    const width = size?.width ?? at.width, depth = size?.depth ?? at.depth;
    const x = size?.x ?? at.x + (width - at.width) / 2, z = size?.z ?? at.z + (depth - at.depth) / 2;
    return { x: x + (by?.x ?? 0), z: z + (by?.z ?? 0), width, depth };
}
