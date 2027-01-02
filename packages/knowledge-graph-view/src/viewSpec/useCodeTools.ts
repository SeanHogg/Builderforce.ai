/**
 * Where the code city's own controls belong (the questions, Colour, Height, and the site's guidance): over the city, inside its code
 * and at its other views. Over the towns and the sessions they are put away, and the Views menu brings them out.
 */
import { useMemo, useRef, useState } from 'react';
import type { AgentWorldRow } from './agentWorldTypes';
import type { WorldSessionEntry } from './sessions/worldSessions';
import type { WorldSpot } from './useWorldVisit';
import type { RigChrome } from './worldGraph';
import type { WorldModeValue } from './worldMode';
import { cityGround, wholeGround } from './worldTowns';

export interface CameraPlace {
    places: readonly AgentWorldRow[];
    /** Where the person was last flown to. */
    spot?: WorldSpot | null | undefined;
    /** Where the camera came to rest; absent while it moves. */
    rest?: RigChrome['rest'] | undefined;
}

/** Wider than this many city grounds, the camera looks at more than the city. */
const CITY_WIDTHS = 2;

/** The camera is at the city. Null while it is on its way: nobody knows yet. Pure. */
export function cameraAtCity({ places, spot, rest }: CameraPlace): boolean | null {
    if (spot && places.some(({ town }) => town?.ground === 'city' && town.place === spot.town)) return true;
    if (!rest) return null;
    const { x, z, width, depth } = cityGround(places);
    return rest.width <= width * CITY_WIDTHS && Math.abs(rest.x - x) <= width / 2 && Math.abs(rest.z - z) <= depth / 2;
}

export interface CodeToolsInputs extends CameraPlace {
    sessions: readonly WorldSessionEntry[] | undefined;
    /** Inside the code, or at another view of it: the controls are about what is on show. */
    inCode: boolean;
}

/** The shell's mode, with the city's controls beside it (`WorldModeContext`). */
export function useCodeTools(mode: WorldModeValue, { places, sessions, spot, rest, inCode }: CodeToolsInputs): WorldModeValue {
    const offered = useMemo(() => wholeGround(places, sessions) !== null, [places, sessions]);
    // On its way, the camera leaves things as they were.
    const last = useRef(false);
    const camera = cameraAtCity({ places, spot, rest }) ?? last.current;
    last.current = camera;
    const atCity = !offered || inCode || camera;
    // What a person asked for holds until they come to the city, or leave it.
    const [asked, setAsked] = useState<{ atCity: boolean; on: boolean } | null>(null);
    // Forgotten then, so it is not back on the next visit.
    if (asked && asked.atCity !== atCity) setAsked(null);
    const shown = asked?.atCity === atCity ? asked.on : atCity;
    return useMemo(() => ({ ...mode, code: { atCity, shown, offered, show: (on) => setAsked({ atCity, on }) } }), [mode, atCity, shown, offered]);
}
