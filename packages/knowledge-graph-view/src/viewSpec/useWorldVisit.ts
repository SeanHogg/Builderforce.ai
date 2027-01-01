/**
 * A host's ask to visit a town, or the whole World (`town: null`): the camera flies there once per ask. An ask made inside a
 * building, an object or another view first comes back out to the city, then flies when the city's camera is up.
 */
import { useEffect, useRef } from 'react';
import type { GroundRect } from './worldEditing';
import type { RigChrome } from './worldGraph';
import type { TownId } from './worldTowns';

export interface WorldVisit {
    /** Null ⇒ the whole World. */
    town: TownId | null;
    /** A new number is a new ask: choosing the same town again flies again. */
    nonce: number;
}

export interface WorldVisitPorts {
    /** The city stage's own rig; null while none is up. */
    rig: RigChrome | null;
    /** The person is inside something, or at another view of the World. */
    away: boolean;
    /** Comes back out to the city. */
    comeOut(): void;
    groundOf(town: TownId): GroundRect | null;
    /** The ask was answered: the host forgets it, so a World mounted later does not fly again. */
    onVisited?: ((nonce: number) => void) | undefined;
}

export function useWorldVisit(visit: WorldVisit | undefined, ports: WorldVisitPorts): void {
    const now = useRef(ports);
    now.current = ports;
    const flown = useRef<number>(undefined);
    const cameOut = useRef<number>(undefined);
    const { rig, away } = ports;
    useEffect(() => {
        if (!visit || !rig || flown.current === visit.nonce) return;
        const { comeOut, groundOf, onVisited } = now.current;
        if (away) {
            if (cameOut.current !== visit.nonce) { cameOut.current = visit.nonce; comeOut(); }
            return;
        }
        flown.current = visit.nonce;
        const ground = visit.town && groundOf(visit.town);
        if (ground && rig.focus) rig.focus(ground);
        else rig.nav('reset');
        onVisited?.(visit.nonce);
    }, [visit, rig, away]);
}
