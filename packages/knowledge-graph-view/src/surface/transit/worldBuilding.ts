import { weakMemo } from '../../memo';
import type { Station, StationModel } from '../stations';

interface WorldBuildingStations {
    id: string;
    name: string;
    stations: Station[];
}

/** Entry files have distinct transit stops but share their component's skyscraper. */
export const groupWorldStations = weakMemo((model: StationModel) => {
    const groups = new Map<string, WorldBuildingStations>();
    const byStation = new Map<string, WorldBuildingStations>();
    for (const station of model.stations) {
        const id = station.component?.id ?? station.id;
        const representative = model.byId.get(id);
        const building = groups.get(id) ?? {
            id: representative?.id ?? station.id,
            name: representative?.name ?? station.component?.name ?? station.name,
            stations: [],
        };
        building.stations.push(station);
        groups.set(id, building);
        byStation.set(station.id, building);
    }
    return { buildings: [...groups.values()], byStation };
}, (model) => model);
