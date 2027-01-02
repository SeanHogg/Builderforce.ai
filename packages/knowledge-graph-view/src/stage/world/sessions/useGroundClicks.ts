/**
 * A click on the ground of something flat (a session's area, a town): the ONE rule of what takes the click first. Objects, signs,
 * buildings and marks win; so does the ground itself while the person walks or holds a tool.
 */

import { useContext, useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import type { StageBus } from '../../anchor/stageBus';
import { groundHeld } from '../../interaction/groundHold';
import { groundUse } from '../../interaction/groundUse';
import { stageBoxOf } from '../../interaction/stageBox';
import { stagePickOf } from '../../interaction/stagePick';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { bindSessionClicks, type SessionClickPorts } from './sessionClicks';

/** `idAt`: what lies under a ground point (design units); null ⇒ nothing here takes the click. */
export function useGroundClicks(bus: StageBus | null, idAt: (point: { x: number; z: number }) => string | null, enter: (id: string) => void): void {
    const site = useContext(WorkspaceSiteContext);
    const { mode } = useContext(WorldModeContext);
    const { gl } = useThree();
    const ports = useRef<SessionClickPorts>(null!);
    ports.current = {
        taken: (x, y) => {
            if (!bus || mode === 'walk' || groundUse(site?.editing) || groundHeld(bus)) return true;
            const box = gl.domElement.getBoundingClientRect();
            return stagePickOf(bus)?.objectAt(x, y) != null || bus.pick(x - box.left, y - box.top) != null;
        },
        sessionAt: (x, y) => {
            const at = bus && stagePickOf(bus)?.groundAt(x, y);
            return at ? idAt({ x: at[0] / U, z: at[1] / U }) : null;
        },
        enter,
    };
    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        return box ? bindSessionClicks(box, gl.domElement, () => ports.current) : undefined;
    }, [gl]);
}
