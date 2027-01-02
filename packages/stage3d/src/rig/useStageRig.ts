/**
 * The stage's rig, wired (PRD 43 B2): ONE {@link RigController} per stage that
 *
 * - re-homes (fits, tweened with the marks; the first placement and reduced motion jump) only when the CAMERA or the
 *   placement's BOUNDS change — an unfold patch, a channel change or a symbol load is a new placement object of the same
 *   camera and extent, and the person's pan and zoom stay where they are;
 * - re-fits on a resize only while the person has not moved the view;
 * - registers +, −, Fit through the host's registration hook, so the overlay's buttons and scale line work for the stage as
 *   for every camera;
 * - binds the gestures of the placement's frame.
 *
 * `placement` null (none yet, or one built for another generation): nothing is fitted. The host supplies what is its own:
 * which fields of a placement's cache key are zoom steps, and how +, − and Fit are registered.
 */

import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { bindGestures } from '../kit/rig/gestures';
import { RigController } from '../kit/rig/rig';
import { placementCamera } from '../kit/placementCamera';
import { fitGroundView } from '../kit/projection';
import { now, TWEEN_MS } from '../kit/tween';
import type { CameraRig, Placement } from '../kit/types';

export interface PanZoom {
    zoomBy(factor: number): void;
    reset(): void;
}

/**
 * What a re-home is keyed by: the camera (the cache key's camera field) and the placement's extent. A GROUND view's
 * extent is its footprint (x, z): the height is the extrude, which the 3D / Flat switch changes, and a switch keeps the
 * person's pan and zoom. An orbit view's height is part of what it frames, so it keeps y.
 */
export function homeKeyOf(p: Pick<Placement, 'cacheKey' | 'bounds' | 'rig'>): string {
    const camera = placementCamera(p);
    const { min, max } = p.bounds;
    const extent = p.rig.view ? `${min.join(',')}|${max.join(',')}` : `${min[0]},${min[2]}|${max[0]},${max[2]}`;
    const view = p.rig.view;
    // Two floors of an exploded building share bounds. Its authored target and distance identify the floor to frame.
    const orbit = view ? `|${p.rig.home.target.join(',')}|${view.distance}` : '';
    return `${camera}|${p.rig.frame}|${extent}${orbit}`;
}

/**
 * True when `next` is `prev` at another semantic-zoom band (the Sequence's `lod`, its lazy symbols) — the same view, so it
 * never re-homes: the zoom that crossed the band is kept (a re-fit would undo it and cross back). `zoomStepFields` are the
 * cache-key fields that may differ.
 */
export function isZoomStep(prev: string, next: string, zoomStepFields: readonly number[]): boolean {
    const a = prev.split('|'), b = next.split('|');
    if (a.length !== b.length || prev === next) return false;
    return a.every((field, i) => field === b[i] || zoomStepFields.includes(i));
}

/** +, − and Fit on the rig — the ONE implementation the overlay's buttons and the stage's nav control both call. */
export function panZoomOf(rig: RigController, reducedMotion: boolean, settle: () => void): PanZoom {
    return {
        zoomBy: (factor: number) => { rig.zoomBy(factor); settle(); },
        reset: () => { rig.fit(now(), reducedMotion ? 0 : TWEEN_MS); settle(); },
    };
}

export interface StageRigOptions {
    placement: Placement | null;
    width: number;
    height: number;
    reducedMotion: boolean;
    box: RefObject<HTMLElement | null>;
    onSettle: () => void;
    wheelStep?: ((dir: 1 | -1) => void) | undefined;
    /** Cache-key fields that are zoom steps, not new views. */
    zoomStepFields: readonly number[];
    /** What stands on the ground the placement is of. From one to another on the same ground the camera stays where it is; absent ⇒ every new home is flown to. */
    subject?: string | undefined;
    /** The host's registration of the rig's pan/zoom (a hook: called every render). */
    usePanZoom(panZoom: PanZoom): void;
}

export function useStageRig({ placement, width, height, reducedMotion, box, onSettle, wheelStep, zoomStepFields, subject, usePanZoom }: StageRigOptions): RigController {
    const rig = useMemo(() => new RigController(), []);
    const lastSubject = useRef<string | undefined>(undefined);
    const homed = useRef<string | null>(null);
    const lastKey = useRef<string | null>(null);
    const settle = useRef(onSettle);
    settle.current = onSettle;
    const stepRef = useRef(wheelStep);
    stepRef.current = wheelStep;
    const frame = useRef<CameraRig['frame']>(placement?.rig.frame ?? 'fill');
    frame.current = placement?.rig.frame ?? frame.current;

    useEffect(() => {
        if (!placement) return;
        const home = fitGroundView(placement.bounds, width, height);
        const key = homeKeyOf(placement);
        const step = lastKey.current !== null && isZoomStep(lastKey.current, placement.cacheKey, zoomStepFields);
        const replaced = subject !== undefined && lastSubject.current !== undefined && lastSubject.current !== subject;
        lastKey.current = placement.cacheKey;
        lastSubject.current = subject;
        if (replaced) { homed.current = key; rig.moveHome(home, placement.rig, width, height); return; }
        if (homed.current === key || step) { homed.current = key; rig.resize(home, width, height); return; }
        const first = homed.current === null;
        homed.current = key;
        rig.setHome(home, placement.rig, width, height, now(), first || reducedMotion ? 0 : TWEEN_MS);
    }, [rig, placement, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

    usePanZoom(panZoomOf(rig, reducedMotion, () => settle.current()));

    useEffect(() => {
        const el = box.current;
        if (!el) return undefined;
        return bindGestures(el, rig, () => frame.current, () => settle.current(), () => stepRef.current);
    }, [rig, box]);

    return rig;
}
