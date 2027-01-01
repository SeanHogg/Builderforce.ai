/**
 * An ask to visit a town, or the whole World (`town: null`): the camera flies there once per ask. An ask made inside a building, an
 * object or another view first comes back out to the city, then flies when the city's camera is up. Without 3D nothing flies: the
 * list that stands in for the ground goes to the town.
 */
import { useEffect, useRef } from 'react';
import type { GroundRect } from './worldEditing';
import type { RigChrome } from './worldGraph';

/** A town or a place in one. */
export interface WorldSpot {
    /** A town, or by the host's id a place in one. */
    town: string;
    /** The town that place is in: where the place itself does not stand, this is flown to. */
    within?: string;
}

export interface WorldVisit extends Omit<WorldSpot, 'town'> {
    /** As a spot's. Null ⇒ the whole World. */
    town: string | null;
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
    groundOf(town: string): GroundRect | null;
    /** All the ground the whole World shows; null ⇒ the rig's own resting view. */
    whole?: GroundRect | null;
    /** Given where there is no 3D: shows the town in the list. */
    list?: ((visit: WorldVisit) => void) | undefined;
    /** The ask was answered: the host forgets it, so a World mounted later does not fly again. */
    onVisited?: ((nonce: number) => void) | undefined;
}

export function useWorldVisit(visit: WorldVisit | undefined, ports: WorldVisitPorts): void {
    const now = useRef(ports);
    now.current = ports;
    const flown = useRef<number>(undefined);
    const cameOut = useRef<number>(undefined);
    const { rig, away } = ports, listed = ports.list !== undefined;
    useEffect(() => {
        if (!visit || flown.current === visit.nonce) return;
        const { comeOut, groundOf, whole, list, onVisited } = now.current;
        if (list) {
            flown.current = visit.nonce;
            list(visit);
            onVisited?.(visit.nonce);
            return;
        }
        if (!rig) return;
        if (away) {
            if (cameOut.current !== visit.nonce) { cameOut.current = visit.nonce; comeOut(); }
            return;
        }
        flown.current = visit.nonce;
        const ground = (visit.town !== null && groundOf(visit.town)) || (visit.within !== undefined && groundOf(visit.within)) || null;
        if (ground && rig.focus) rig.focus(ground);
        else if (whole && rig.survey) rig.survey(whole);
        else rig.nav('reset');
        onVisited?.(visit.nonce);
    }, [visit, rig, away, listed]);
}
