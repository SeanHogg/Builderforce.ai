/**
 * The host's towns as the World's own place rows. A host names its towns and what stands in each (the `towns` capability); here
 * every town and every place in it becomes ONE row, so the layers, the plates, the search and the camera treat them like any other
 * place. The package knows no town's places itself: with no towns given, none stand. Pure.
 */

import type { WorldTone } from '../scene/themeTokens';
import { TOWN_IDS, type TownId } from '../stage/world/terrain/townSites';
import type { AgentWorldRow } from './agentWorldTypes';

/** A town's colour: its area's, or My account's own. */
export type TownHue = Extract<WorldTone, 'areaIdea' | 'areaMake' | 'areaRun' | 'areaMeasure' | 'areaReach' | 'account'>;

/** One place of a town: a building, in the host's words. */
export interface WorldTownPlace {
    /** The host's id: the camera flies to it by this name. */
    id: string;
    name: string;
    /** A design-system icon name: where the place is listed, and the building's shape (`townBuildings.ts`). */
    icon: string;
    /** How many things wait there for the person. */
    needs?: number;
    /** Goes to it. The host shows it in the World's left panel (`ObjectViewModel.place`), or flies somewhere. */
    open(): void;
}

export interface WorldTown {
    id: TownId;
    name: string;
    hue: TownHue;
    needs?: number;
    places: readonly WorldTownPlace[];
}

/** What a town's or a place's row carries beside its name. */
export interface TownFacts {
    town: TownId;
    hue: TownHue;
    /** A building; absent ⇒ the town itself. */
    place?: string;
    icon?: string;
    needs: number;
}

const TOWN_ROW = 'town:', PLACE_ROW = 'town-place:';

/** The row of a town. */
export const townRowId = (town: TownId): string => `${TOWN_ROW}${town}`;
/** The row of a place in a town, by the host's id. */
export const townPlaceRowId = (place: string): string => `${PLACE_ROW}${place}`;

/** Every town followed by its places, in the order the towns stand. */
export function townRows(towns: readonly WorldTown[]): AgentWorldRow[] {
    const order = [...towns].sort((a, b) => TOWN_IDS.indexOf(a.id) - TOWN_IDS.indexOf(b.id));
    return order.flatMap(({ id: town, name, hue, needs = 0, places }) => [
        { id: townRowId(town), title: name, landmark: 'town' as const, town: { town, hue, needs } },
        ...places.map((place): AgentWorldRow => ({
            id: townPlaceRowId(place.id), title: place.name, detail: name, landmark: 'townPlace',
            town: { town, hue, place: place.id, icon: place.icon, needs: place.needs ?? 0 },
        })),
    ]);
}
