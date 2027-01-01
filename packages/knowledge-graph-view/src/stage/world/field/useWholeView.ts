/**
 * The whole World opens over all of it: the HQ, every town and every session (`wholeGround`). A camera somebody already moved is not
 * taken from them by a list that only now arrived. In a session the camera is its board's: it knows the view the person left and when
 * the board's place is settled (`WorldEditing.onCamera`).
 */

import { useEffect, useRef } from 'react';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { surveyGround, worldCameraOf, type WorldView } from './worldCamera';

/** How far off its way a view may be and still be on it, design units. */
const SLACK = 0.5;
const apart = (a: WorldView, b: WorldView) => Math.hypot(a.x - b.x, a.z - b.z, a.width - b.width);

/** Whether the camera is where the last flight left from, where it goes to, or between the two: nobody moved it. */
export const untouched = (now: WorldView, from: WorldView, to: WorldView): boolean => apart(from, now) + apart(now, to) <= apart(from, to) + SLACK;

export function useWholeView(bus: StageBus, ground: GroundRect | null, entered: string | null, panelShare: (() => number) | undefined): void {
    /** The last flight; `from` alone ⇒ where the camera stood before any. Null ⇒ out of a session again: the view over all is always shown. */
    const flight = useRef<{ from: WorldView; to: WorldView } | null>(null);
    const shown = useRef('');
    useEffect(() => { const view = worldCameraOf(bus).view(); flight.current = { from: view, to: view }; }, [bus]);
    const key = ground && JSON.stringify(ground);
    useEffect(() => {
        if (entered !== null) { shown.current = ''; flight.current = null; return; }
        if (!ground || !key || shown.current === key) return;
        const now = worldCameraOf(bus).view(), last = flight.current;
        if (last && !untouched(now, last.from, last.to)) return;
        shown.current = key;
        const to = surveyGround(bus, ground, panelShare?.());
        flight.current = { from: now, to: to ?? now };
    }, [bus, entered, key]); // eslint-disable-line react-hooks/exhaustive-deps -- the key is the ground
}
