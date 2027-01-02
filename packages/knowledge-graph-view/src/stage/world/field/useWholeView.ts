/**
 * The whole World opens over all of it: the HQ, every town and every session (`wholeGround`). A camera somebody already moved is not
 * taken from them by a list that only now arrived. In a session the camera is its board's: it knows the view the person left and when
 * the board's place is settled (`WorldEditing.onCamera`). Either way the ground the camera was last sent over stays framed in the free
 * part of the stage while nobody moved it, whatever size the stage gets and whichever panel opens (`surveyed.ts`).
 */

import { useEffect, useRef } from 'react';
import { rigOf } from '@builderforce/stage3d/kit';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { useStageFrame } from '../../interaction/project';
import { noteEntered, surveyNow } from './surveyed';
import { surveyGround, worldCameraOf, type WorldView } from './worldCamera';

/** How far off its way a view may be and still be on it, design units. */
const SLACK = 0.5;
const apart = (a: WorldView, b: WorldView) => Math.hypot(a.x - b.x, a.z - b.z, a.width - b.width);

/** Whether the camera is where the last flight left from, where it goes to, or between the two: nobody moved it. */
export const untouched = (now: WorldView, from: WorldView, to: WorldView): boolean => apart(from, now) + apart(now, to) <= apart(from, to) + SLACK;

/** A panel's share that differs by less than this frames the same. */
const SAME_SHARE = 0.005;

/** Flies the last survey again where the stage is not what it was worked out for. `share`: the open panel's now; absent, as it was. */
export function keepSurveyed(bus: StageBus, share?: number): void {
    const survey = surveyNow(bus), rig = rigOf(bus);
    if (!survey || !rig || !(rig.width > 0) || !(rig.height > 0)) return;
    const beside = share ?? survey.share;
    if (survey.landing && rig.width === survey.width && rig.height === survey.height && Math.abs(beside - survey.share) < SAME_SHARE) return;
    surveyGround(bus, survey.ground, beside, survey.viewOver);
}

/** `canvas`: the stage's own, which the shell's left panel is found from. `shell`: what the stages of one World share (`noteEntered`). */
export function useWholeView(bus: StageBus, ground: GroundRect | null, entered: string | null, panelShare: (() => number) | undefined, canvas?: Element, shell?: object): void {
    /** The last flight; `from` alone ⇒ where the camera stood before any. Null ⇒ out of a session again: the view over all is always shown. */
    const flight = useRef<{ from: WorldView; to: WorldView } | null>(null);
    const shown = useRef('');
    const shareNow = useRef(panelShare);
    shareNow.current = panelShare;
    useEffect(() => { const view = worldCameraOf(bus).view(); flight.current = { from: view, to: view }; }, [bus]);
    // Before the board's own camera is handed on, which asks whether the person came here in the World.
    useEffect(() => { noteEntered(bus, entered, shell); }, [bus, entered, shell]);
    const key = ground && JSON.stringify(ground);
    useEffect(() => {
        if (entered !== null) { shown.current = ''; flight.current = null; return; }
        if (!ground || !key || shown.current === key) return;
        const now = worldCameraOf(bus).view(), last = flight.current;
        if (last && !untouched(now, last.from, last.to) && !surveyNow(bus)) return;
        shown.current = key;
        const to = surveyGround(bus, ground, panelShare?.());
        flight.current = { from: now, to: to ?? now };
    }, [bus, entered, key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key is the ground
    // A frame compares two numbers; the panel's share is read from the page only when the panel changes and when a flight has landed.
    useStageFrame(bus, () => keepSurveyed(bus));
    useEffect(() => {
        const again = () => keepSurveyed(bus, shareNow.current?.());
        again();
        const drawer = canvas?.closest('.aw-shell')?.querySelector('.aw-drawer');
        const watch = drawer && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(again) : null;
        if (drawer) watch?.observe(drawer);
        const offSettle = bus.onSettle?.(again);
        return () => { watch?.disconnect(); offSettle?.(); };
    }, [bus, canvas]);
}
