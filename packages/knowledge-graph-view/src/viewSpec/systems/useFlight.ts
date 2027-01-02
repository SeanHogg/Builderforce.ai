/**
 * A flight a list asks for: to a stretch of the ground. Asked inside a building, an object or another view, it first comes back out to
 * the city and flies once the city's camera is up. Undefined where nothing can fly (no 3D), so a list offers no flight there.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { GroundRect } from '../worldEditing';
import type { RigChrome } from '../worldGraph';

export interface FlightPorts {
    /** The city stage's own rig; null while none is up. */
    rig: RigChrome | null;
    /** The person is inside something, or at another view of the World. */
    away: boolean;
    /** Comes back out to the city. */
    comeOut(): void;
    /** The camera is on its way: a panel that hides the ground gives way. */
    onFlight?: (() => void) | undefined;
}

export type Flight = (ground: GroundRect) => void;

export function useFlight(ports: FlightPorts): Flight | undefined {
    const now = useRef(ports);
    now.current = ports;
    const owed = useRef<GroundRect | null>(null);
    const land = useCallback(() => {
        const { rig, away } = now.current, ground = owed.current;
        if (!ground || away || !rig?.focus) return;
        owed.current = null;
        rig.focus(ground);
    }, []);
    const { rig, away } = ports;
    useEffect(land, [land, rig, away]);
    const fly = useCallback<Flight>((ground) => {
        owed.current = ground;
        if (now.current.away) now.current.comeOut(); else land();
        now.current.onFlight?.();
    }, [land]);
    return rig && !rig.noWebgl && (away || rig.focus) ? fly : undefined;
}
