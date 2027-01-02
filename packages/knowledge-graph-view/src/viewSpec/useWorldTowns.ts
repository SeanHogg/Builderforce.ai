/**
 * The towns in the shell: their rows beside the host's other places, which of them the person is at, and the way to one. A town that
 * is pressed is flown to; a building is flown to and its place opened. Where the person is, and the flight a choice owes, are the
 * host's to keep (`spot`, `visit`): this only asks (`onVisit`), so the menu and the World never say two things. A place open in the
 * panel is where the person is, whatever the camera shows: going to its town, or to the World, closes it.
 */
import { useCallback, useMemo, useRef } from 'react';
import type { AreaLead } from '@builderforce/agent-world/stage';
import type { WorldLayout } from '@builderforce/creation-canvas-contract';
import { rowsAsLaid } from '../stage/world/build/layoutRows';
import type { AgentWorldRow } from './agentWorldTypes';
import type { WorldSpot } from './useWorldVisit';
import type { WorldCrumb } from './worldGraph';
import { townRows, type TownId, type WorldTown } from './worldTowns';

const NO_TOWNS: readonly WorldTown[] = [];

export interface WorldTownsView {
    /** The host's places, then the towns and theirs, each with where the workspace put it. */
    places: readonly AgentWorldRow[];
    /** Who leads the towns. */
    leads: readonly AreaLead[];
    /** Opens a town's row or a building's; false when the row is neither. */
    go(rowId: string): boolean;
    /** The town a spot is in, where it stands here. */
    townOf(spot: Pick<WorldSpot, 'within'> & { town: string | null }): TownId | null;
    /** World › Town › Place; empty over the whole World. */
    trail: readonly WorldCrumb[];
    /** Climbs the trail: 0 is the World, 1 the town. */
    climb(depth: number): void;
}

/** The place open in the panel. */
export interface OpenTownPlace {
    /** Its building, by the host's id; absent ⇒ it stands in no town. */
    place?: string | undefined;
    raise(): void;
    close(): void;
}

export interface WorldTownsInputs {
    towns: readonly WorldTown[] | undefined;
    places: readonly AgentWorldRow[];
    worldName: string;
    /** Where the person is. */
    spot: WorldSpot | null | undefined;
    onVisit: ((target: string | null) => void) | undefined;
    opened?: OpenTownPlace | undefined;
    /** Where the workspace put things (`WorldBuild.layout`). Absent ⇒ every place stands as designed. */
    layout?: WorldLayout | undefined;
}

export function useWorldTowns({ towns = NO_TOWNS, places: hostPlaces, worldName, spot, onVisit, opened, layout }: WorldTownsInputs): WorldTownsView {
    const rows = useMemo(() => townRows(towns), [towns]);
    const leads = useMemo(() => towns.flatMap(({ lead }) => lead ?? []), [towns]);
    const all = useMemo(() => (rows.length ? [...hostPlaces, ...rows] : hostPlaces), [hostPlaces, rows]);
    const places = useMemo(() => rowsAsLaid(all, layout), [all, layout]);
    const panel = useRef(opened);
    panel.current = opened;
    const go = useCallback((rowId: string) => {
        const facts = rows.find((row) => row.id === rowId)?.town;
        if (!facts) return false;
        const open = panel.current, opens = facts.place !== undefined && !facts.ground;
        if (!opens) open?.close();
        onVisit?.(facts.place ?? facts.town);
        if (!opens) return true;
        // The one that is open already is only brought forward: opened again, it would start over.
        if (open?.place === facts.place) open?.raise();
        else towns.flatMap((town) => town.places).find(({ id }) => id === facts.place)?.open();
        return true;
    }, [rows, towns, onVisit]);

    const rowAt = useCallback((target: string | null | undefined) =>
        (target == null ? undefined : rows.find(({ town }) => (town?.place ?? town?.town) === target)), [rows]);
    const townOf: WorldTownsView['townOf'] = ({ town, within }) => (rowAt(town) ?? rowAt(within))?.town?.town ?? null;
    const here = rowAt(opened?.place) ?? (spot ? rowAt(spot.town) ?? rowAt(spot.within) : undefined), town = rowAt(here?.town?.town);
    const trail = useMemo<readonly WorldCrumb[]>(() => (here && town
        ? [worldName, town.title, ...(here === town ? [] : [here.title])].map((name, depth) => ({ depth, name })) : []), [here, town, worldName]);
    const climb = (depth: number) => {
        opened?.close();
        onVisit?.(depth === 0 ? null : town?.town?.town ?? null);
    };
    return { places, leads, go, townOf, trail, climb };
}
