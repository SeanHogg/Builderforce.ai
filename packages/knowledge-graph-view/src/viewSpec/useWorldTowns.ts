/**
 * The towns in the shell: their rows beside the host's other places, which of them the camera is at, and the way to one. A town
 * that is pressed is flown to; a building is flown to and its place opened. Every flight is a `WorldVisit`, the host's own or this
 * one's, so there is one way to fly (`useWorldVisit`).
 */
import { useCallback, useMemo, useState } from 'react';
import type { AgentWorldRow } from './agentWorldTypes';
import type { WorldVisit } from './useWorldVisit';
import type { WorldCrumb } from './worldGraph';
import { townRows, type WorldTown } from './worldTowns';

const NO_TOWNS: readonly WorldTown[] = [];

export interface WorldTownsView {
    /** The host's places, then the towns and theirs. */
    places: readonly AgentWorldRow[];
    /** The flight asked for in the World itself. */
    asked: WorldVisit | undefined;
    /** Opens a town's row or a building's; false when the row is neither. */
    go(rowId: string): boolean;
    /** The camera went to this town or place, or back over the whole World. */
    arrived(target: string | null): void;
    /** World › Town › Place; empty over the whole World. */
    trail: readonly WorldCrumb[];
    /** Climbs the trail: 0 is the World, 1 the town. */
    climb(depth: number): void;
}

export function useWorldTowns(towns: readonly WorldTown[] = NO_TOWNS, hostPlaces: readonly AgentWorldRow[], worldName: string): WorldTownsView {
    const rows = useMemo(() => townRows(towns), [towns]);
    const places = useMemo(() => (rows.length ? [...hostPlaces, ...rows] : hostPlaces), [hostPlaces, rows]);
    const [asked, setAsked] = useState<WorldVisit>();
    const [at, arrived] = useState<string | null>(null);
    const flyTo = useCallback((target: string | null) => setAsked((last) => ({ town: target, nonce: (last?.nonce ?? 0) + 1 })), []);
    const go = useCallback((rowId: string) => {
        const facts = rows.find((row) => row.id === rowId)?.town;
        if (!facts) return false;
        flyTo(facts.place ?? facts.town);
        if (facts.place) towns.flatMap((town) => town.places).find(({ id }) => id === facts.place)?.open();
        return true;
    }, [rows, towns, flyTo]);

    const here = at === null ? undefined : rows.find(({ town }) => (town?.place ?? town?.town) === at);
    const town = here && rows.find((row) => row.town?.town === here.town?.town && !row.town?.place);
    const trail = useMemo<readonly WorldCrumb[]>(() => (here && town
        ? [worldName, town.title, ...(here === town ? [] : [here.title])].map((name, depth) => ({ depth, name })) : []), [here, town, worldName]);
    const climb = (depth: number) => flyTo(depth === 0 ? null : town?.town?.town ?? null);
    return { places, asked, go, arrived, trail, climb };
}
