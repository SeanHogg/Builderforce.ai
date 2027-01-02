/**
 * Tells the host when a move of the camera has come to rest. The view the stage opens with is nobody's move, and neither is the view
 * over the whole World or over a session as it is entered (`surveyed.ts`), nor what a new size of the stage makes of it.
 */

import { useEffect, useRef } from 'react';
import { rigOf } from '@builderforce/stage3d/kit';
import type { WorldCamera } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { useStageFrame } from '../../interaction/project';
import { surveyNow } from './surveyed';

/** Still for this long is at rest. */
export const SETTLED_MS = 400;

export function useSettledView(bus: StageBus, camera: WorldCamera, onView: (() => void) | undefined): void {
    const told = useRef(onView);
    told.current = onView;
    const last = useRef<{ x: number; z: number; width: number } | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    useStageFrame(bus, () => {
        if (!told.current) return;
        const view = camera.view(), before = last.current;
        if (before && before.x === view.x && before.z === view.z && before.width === view.width) return;
        last.current = view;
        if (!before) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { if (rigOf(bus)?.userMoved && !surveyNow(bus)) told.current?.(); }, SETTLED_MS);
    });
}
