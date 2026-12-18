/**
 * The website lots' world layer (`worldLayers.ts`, id `website-lots`): the adapter that reads the shell's places
 * (`usePlaceLayer`) and stands every site the user makes on its own lot beyond the HQ, with its folder tree and run state.
 * It derives each lot's view (`lotViews`) and tags each lot's group with its place handle and Run / Publish; the lot visual
 * reads no context. Everything it draws is in design units, scaled by `U`, over one unit box. Its signs are the signs
 * layer's (`lotAnchors`).
 */

import { useMemo } from 'react';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldLayerProps } from '../worldLayers';
import { usePlaceLayer } from '../usePlaceLayer';
import { UNIT_BOX, useShapeGeometry } from '../worldShapes';
import { WebsiteLot } from './WebsiteLot';
import { lotViews } from './lotView';

const NO_ROWS: readonly AgentWorldRow[] = [];

export function WebsiteLotLayer({ colors, world, reducedMotion }: WorldLayerProps) {
    const layer = usePlaceLayer();
    const box = useShapeGeometry(UNIT_BOX);
    const rows = layer?.places.lots ?? NO_ROWS;
    const folders = layer?.site.folders;
    const run = layer?.site.run;
    const placeAction = layer?.site.placeAction;
    const lots = useMemo(() => lotViews(rows, { folders, run, placeAction }, colors, world),
        [rows, folders, run, placeAction, colors, world]);
    if (!layer) return null;
    return <group scale={U}>
        {lots.map(({ row, shape, look, colours, handle }) => <group key={row.id} name={`lot:${row.id}`} userData={handle}>
            <WebsiteLot shape={shape} look={look} colours={colours} box={box} reducedMotion={reducedMotion} />
        </group>)}
    </group>;
}
