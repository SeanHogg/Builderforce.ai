/** The ground of the code city the World on show has now, for who is not in its stage: the arrangement of a World file. */

import { useContext, useEffect } from 'react';
import { StageBusContext } from '../../anchor/stageBus';
import { cityOf, type CityGroundList } from '../build/worldThings';

let shown: CityGroundList = [];

/** Empty while no city is on show. */
export const cityOnShow = (): CityGroundList => shown;

/** Keeps it told while the stage shows the World (`world`). */
export function useCityOnShow(world: boolean): void {
    const bus = useContext(StageBusContext);
    useEffect(() => {
        if (!bus || !world) return undefined;
        const read = () => { shown = cityOf(bus) ?? []; };
        read();
        const stop = bus.onPlacement(read);
        return () => { stop(); shown = []; };
    }, [bus, world]);
}
