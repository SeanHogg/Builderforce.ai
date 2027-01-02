/** Every row the World draws, for a 3D file of it: the host's, the towns', and the HQ, which always stands. Where the design has them. Pure. */

import type { RoomSurroundings } from '../../../roomDesigner/roomDesignerTypes';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { townRows } from '../../../viewSpec/worldTowns';
import { rowsIn } from '../placeRegistry';

const HQ_ROW: AgentWorldRow = { id: 'hq', title: 'HQ', landmark: 'hq' };

export const rowsInWorld = ({ places, towns = [] }: Pick<RoomSurroundings, 'places' | 'towns'>): readonly AgentWorldRow[] =>
    [...(rowsIn(places, 'hq').length ? [] : [HQ_ROW]), ...places, ...townRows(towns)];
