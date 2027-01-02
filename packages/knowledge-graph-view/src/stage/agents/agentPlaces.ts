/**
 * What the agent layout reads of the world's places (mockup `targetFor`, M:1860-1890): where each place stands (its door is
 * where an agent at work on it stands, `placeSlots`) and the HQ room's seats (where an agent with nowhere to work sits). Read
 * from the current host's places (`WorkspaceSiteContext`, which the empty lot's stage sits under too): no places ⇒ null.
 */

import { useContext, useMemo } from 'react';
import type { Seat, SlotPosition } from '@builderforce/agent-world/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { hqAt } from '../world/build/hqAt';
import { usePlaceAnchors } from '../world/placeAnchors';
import { WorkspaceSiteContext } from '../world/hq/siteContext';
import { hqPieceStands } from '../world/hq/hqPieceStands';
import { hqSeats } from '../world/hq/hqSeats';
import { hqDesignOf } from '../world/hq/hqLayout';
import { designInView } from '../../roomDesigner/roomView';
import { townStands } from '../world/towns/townStands';
import { placeSpots, type PlaceSpot } from './placeSlots';
import { townLeadSlots } from './townLeads';

export interface AgentPlaces {
    readonly spots: readonly PlaceSpot[];
    readonly seats: readonly Seat[];
    /** Where somebody stands at each piece of the HQ room that is bound to a person, agent, meeting or session. */
    readonly pieces?: readonly SlotPosition[];
    /** Where the lead of each town stands while it works on nothing (`townLeads.ts`). */
    readonly leads?: readonly SlotPosition[];
    /** The middle of the HQ, where the plaza is: every door faces it and the crowd gathers round it. Absent ⇒ the middle of the world. */
    readonly hq?: { readonly x: number; readonly z: number };
}

/** The context adapter: the current host's places and HQ seats, world units. */
export function useAgentPlaces(): AgentPlaces | null {
    const site = useContext(WorkspaceSiteContext);
    const anchors = usePlaceAnchors();
    const places = site?.places;
    const design = site?.room?.design;
    const view = site?.room?.view;
    const level = view?.level, inside = view?.inside ?? null;
    return useMemo(() => {
        if (!places) return null;
        // Nobody sits on a chair, or stands at a desk, that is not on show.
        const room = designInView(hqDesignOf(design), { level, inside });
        const hq = hqAt(places);
        return { spots: placeSpots(anchors, places, U), seats: hqSeats(room, U, hq), pieces: hqPieceStands(room, U, hq), leads: townLeadSlots(townStands(places), U),
            hq: { x: hq.x * U, z: hq.z * U } };
    }, [anchors, places, design, level, inside]);
}
