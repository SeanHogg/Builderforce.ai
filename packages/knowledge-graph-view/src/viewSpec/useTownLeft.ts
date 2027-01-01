/**
 * Says when the person is in a town no longer: the camera came to rest off its ground, or a session was entered. A flight still owed or
 * still under way is no leaving: only where the camera rests is judged (`RigChrome.rest`).
 */
import { useEffect, useRef } from 'react';
import type { GroundRect } from './worldEditing';
import type { RigChrome } from './worldGraph';

/** Seen this many times wider than the town, the view is of the World and no longer of the town. */
const TOO_WIDE = 5;

export function offGround({ x, z, width, depth }: GroundRect, rest: NonNullable<RigChrome['rest']>): boolean {
    return Math.abs(rest.x - x) > width || Math.abs(rest.z - z) > depth || rest.width > Math.max(width, depth) * TOO_WIDE;
}

export interface TownLeftPorts {
    /** The person is in a town, and no flight is owed. */
    there: boolean;
    /** The town's own ground; null ⇒ it does not stand. */
    ground: GroundRect | null;
    /** The session the person is in. */
    entered: string | null | undefined;
    onLeft: (() => void) | undefined;
}

export function useTownLeft(rig: RigChrome | null, ports: TownLeftPorts): void {
    const now = useRef(ports);
    now.current = ports;
    useEffect(() => {
        const { there, ground, onLeft } = now.current;
        if (there && rig?.rest && (!ground || offGround(ground, rig.rest))) onLeft?.();
    }, [rig]);
    const { entered } = ports;
    useEffect(() => { if (entered && now.current.there) now.current.onLeft?.(); }, [entered]);
}
