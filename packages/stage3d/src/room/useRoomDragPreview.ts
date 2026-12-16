/**
 * THE ONE DRAG PREVIEW for a room's furniture — used by the canvas Room designer and by the Agent World's HQ room (AE-G104).
 *
 * A drag reports sixty points a second. Written straight to the board, each one would be an autosave, an undo step and a relay
 * ping to every collaborator. So a drag moves a PREVIEW here, and only putting the piece down writes the design, once.
 *
 * Every read goes through refs, so a handler captured at pointer down still moves and puts down what was DRAWN. While the
 * host is not designing nothing is in flight: the preview is not shown, and a drag left mid-way (its grip unmounted before
 * the put-down) is dropped rather than carried into the next one.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';

export interface RoomDragPreview {
    /** What to draw: the design, or the drag in flight over it. */
    shown: CanvasRoomDesign;
    /** What a drag step moves from: the drag in flight, else the latest design. */
    current(): CanvasRoomDesign;
    /** The latest design, for a change that is not a drag (turn, remove). */
    latest(): CanvasRoomDesign;
    /** A new grip starts from the design, never from a drag left mid-way. */
    begin(): void;
    /** Draws a drag step. */
    show(next: CanvasRoomDesign): void;
    /** Puts the piece down: hands the drag to `commit`, once, when one is in flight. */
    end(commit: (next: CanvasRoomDesign) => void): void;
    /** Calls the drag off (a cancelled pointer): the preview is dropped and nothing is committed. */
    cancel(): void;
}

export function useRoomDragPreview(design: CanvasRoomDesign, enabled = true): RoomDragPreview {
    const [preview, setPreview] = useState<CanvasRoomDesign | null>(null);
    const previewRef = useRef<CanvasRoomDesign | null>(null);
    const designRef = useRef(design);
    designRef.current = design;

    const clear = useCallback(() => { previewRef.current = null; setPreview(null); }, []);
    useEffect(() => { if (!enabled && previewRef.current) clear(); }, [enabled, clear]);

    const handlers = useMemo(() => ({
        current: () => previewRef.current ?? designRef.current,
        latest: () => designRef.current,
        begin: clear,
        cancel: clear,
        show: (next: CanvasRoomDesign) => { previewRef.current = next; setPreview(next); },
        end: (commit: (next: CanvasRoomDesign) => void) => {
            const moved = previewRef.current;
            clear();
            if (moved && moved !== designRef.current) commit(moved);
        },
    }), [clear]);

    return { shown: (enabled ? preview : null) ?? design, ...handlers };
}
