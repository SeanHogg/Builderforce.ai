/**
 * The towns in the shell: their rows beside the host's other places, which of them the person is at, and the way to one. A town that
 * is pressed is flown to; a building is flown to and its place opened. Where the person is, and the flight a choice owes, are the
 * host's to keep (`spot`, `visit`): this only asks (`onVisit`), so the menu and the World never say two things.
 */
import { useCallback, useMemo } from 'react';
import type { AgentWorldRow } from './agentWorldTypes';
import type { WorldSpot } from './useWorldVisit';
import type { WorldCrumb } from './worldGraph';
import { townRows, type TownId, type WorldTown } from './worldTowns';

const NO_TOWNS: readonly WorldTown[] = [];

export interface WorldTownsView {
    /** The host's places, then the towns and theirs. */
    places: readonly AgentWorldRow[];
    /** Opens a town's row or a building's; false when the row is neither. */
    go(rowId: string): boolean;
    /** The town a spot is in, where it stands here. */
    townOf(spot: Pick<WorldSpot, 'within'> & { town: string | null }): TownId | null;
    /** World › Town › Place; empty over the whole World. */
    trail: readonly WorldCrumb[];
    /** Climbs the trail: 0 is the World, 1 the town. */
    climb(depth: number): void;
}

export interface WorldTownsInputs {
    towns: readonly WorldTown[] | undefined;
    places: readonly AgentWorldRow[];
    worldName: string;
    /** Where the person is. */
    spot: WorldSpot | null | undefined;
    onVisit: ((target: string | null) => void) | undefined;
}

export function useWorldTowns({ towns = NO_TOWNS, places: hostPlaces, worldName, spot, onVisit }: WorldTownsInputs): WorldTownsView {
    const rows = useMemo(() => townRows(towns), [towns]);
    const places = useMemo(() => (rows.length ? [...hostPlaces, ...rows] : hostPlaces), [hostPlaces, rows]);
    const go = useCallback((rowId: string) => {
        const facts = rows.find((row) => row.id === rowId)?.town;
        if (!facts) return false;
        onVisit?.(facts.place ?? facts.town);
        if (facts.place) towns.flatMap((town) => town.places).find(({ id }) => id === facts.place)?.open();
        return true;
    }, [rows, towns, onVisit]);

    const rowAt = useCallback((target: string | null | undefined) =>
        (target == null ? undefined : rows.find(({ town }) => (town?.place ?? town?.town) === target)), [rows]);
    const townOf: WorldTownsView['townOf'] = ({ town, within }) => (rowAt(town) ?? rowAt(within))?.town?.town ?? null;
    const here = spot ? rowAt(spot.town) ?? rowAt(spot.within) : undefined, town = rowAt(here?.town?.town);
    const trail = useMemo<readonly WorldCrumb[]>(() => (here && town
        ? [worldName, town.title, ...(here === town ? [] : [here.title])].map((name, depth) => ({ depth, name })) : []), [here, town, worldName]);
    const climb = (depth: number) => onVisit?.(depth === 0 ? null : town?.town?.town ?? null);
    return { places, go, townOf, trail, climb };
}
