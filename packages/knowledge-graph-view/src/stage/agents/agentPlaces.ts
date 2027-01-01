/**
 * What the agent layout reads of the world's places (mockup `targetFor`, M:1860-1890): where each place stands (its door is
 * where an agent at work on it stands, `placeSlots`) and the HQ room's seats (where an agent with nowhere to work sits). Read
 * from the current host's places (`WorkspaceSiteContext`, which the empty lot's stage sits under too): no places ⇒ null.
 */

import { useContext, useMemo } from 'react';
import type { Seat, SlotPosition } from '@builderforce/agent-world/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { usePlaceAnchors } from '../world/placeAnchors';
import { WorkspaceSiteContext } from '../world/hq/siteContext';
import { hqPieceStands } from '../world/hq/hqPieceStands';
import { hqSeats } from '../world/hq/hqSeats';
import { hqDesignOf } from '../world/hq/hqLayout';
import { placeSpots, type PlaceSpot } from './placeSlots';

export interface AgentPlaces {
    readonly spots: readonly PlaceSpot[];
    readonly seats: readonly Seat[];
    /** Where somebody stands at each piece of the HQ room that is bound to a person, agent, meeting or session. */
    readonly pieces?: readonly SlotPosition[];
}

/** The context adapter: the current host's places and HQ seats, world units. */
export function useAgentPlaces(): AgentPlaces | null {
    const site = useContext(WorkspaceSiteContext);
    const anchors = usePlaceAnchors();
    const places = site?.places;
    const design = site?.room?.design;
    return useMemo(() => {
        if (!places) return null;
        const room = hqDesignOf(design);
        return { spots: placeSpots(anchors, places, U), seats: hqSeats(room, U), pieces: hqPieceStands(room, U) };
    }, [anchors, places, design]);
}
