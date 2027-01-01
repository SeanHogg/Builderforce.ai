/**
 * The World's towns: the method's five stages as places on the ground. A town is the ground round the landmarks that stand for
 * it, so the host's menu can fly to one (`useWorldVisit`) without knowing where anything was laid out.
 */
import type { HqRoomSize } from '../stage/world/hq/hqLayout';
import { boundsOf } from '../stage/world/field/placedSlots';
import { placeAnchors } from '../stage/world/placeAnchors';
import type { AgentWorldLandmark, AgentWorldRow } from './agentWorldTypes';
import type { GroundRect } from './worldEditing';

export type TownId = 'idea' | 'make' | 'run' | 'measure' | 'reach';

/** The landmark each town stands round: the same object its stage opens from the World's own header. */
export const TOWN_LANDMARK: Readonly<Record<TownId, AgentWorldLandmark>> = {
    idea: 'board', make: 'app', run: 'ops', measure: 'insights', reach: 'launch',
};

/** The ground shown round one landmark, design units: the object with its neighbours, not a close-up of its sign. */
const TOWN_SPAN = 18;

/** The ground a town covers; null when none of its landmarks stand in this World. */
export function townGround(town: TownId, places: readonly AgentWorldRow[], room?: HqRoomSize): GroundRect | null {
    const kind = TOWN_LANDMARK[town];
    return boundsOf(placeAnchors(places, 1, room)
        .filter((anchor) => anchor.kind === kind)
        .map(({ position: [x, , z] }) => ({ x, z, width: TOWN_SPAN, depth: TOWN_SPAN })));
}
