/**
 * The shell's flights over the World: a visit the host owes is flown (`useWorldVisit`), leaving the town is told (`useTownLeft`), and
 * without 3D the list of towns goes to the one asked for instead. Gives that list for the site (`TownsHere`).
 */
import { useCallback, useMemo, useState } from 'react';
import type { TownsListed } from '../stage/world/hq/siteContext';
import type { AgentWorldRow, AgentWorldSurfaceProps, WorldRoom } from './agentWorldTypes';
import { useTownLeft } from './useTownLeft';
import type { WorldTownsView } from './useWorldTowns';
import { useWorldVisit, type WorldVisit, type WorldVisitPorts } from './useWorldVisit';
import { townGround, wholeGround, type TownId } from './worldTowns';

export interface TownFlightInputs extends Pick<WorldVisitPorts, 'rig' | 'away' | 'comeOut'>,
    Pick<AgentWorldSurfaceProps, 'towns' | 'visit' | 'onVisited' | 'spot' | 'onLeftTown' | 'sessions'> {
    town: WorldTownsView;
    places: readonly AgentWorldRow[];
    room: WorldRoom | undefined;
    noWebgl: boolean;
    heading: string;
}

export function useTownFlights({ town, places, room, sessions, rig, away, comeOut, noWebgl, heading, towns, visit, onVisited, spot, onLeftTown }: TownFlightInputs): TownsListed | undefined {
    const [goTo, setGoTo] = useState<TownId | null>(null);
    const groundOf = (target: string) => townGround(target, places, room?.design);
    const whole = useMemo(() => wholeGround(places, sessions?.list), [places, sessions?.list]);
    const list = (asked: WorldVisit) => setGoTo(town.townOf(asked));
    useWorldVisit(visit, { rig, away, comeOut, groundOf, whole, list: noWebgl && towns ? list : undefined, onVisited });
    const there = spot != null && !visit;
    // The city is listed in a town and stands elsewhere: it is left by leaving its own ground.
    const apart = there && places.some((row) => row.town?.ground && row.town.place === spot.town);
    useTownLeft(rig, { there, ground: there ? groundOf(apart ? spot.town : town.townOf(spot) ?? spot.within ?? spot.town) : null, entered: sessions?.entered, onLeft: onLeftTown });
    const shown = useCallback(() => setGoTo(null), []);
    return useMemo(() => (towns?.length ? { heading, list: towns, goTo, shown } : undefined), [heading, towns, goTo, shown]);
}
