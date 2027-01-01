/**
 * The HQ room's world layer (`worldLayers.ts`, id `hq-room`): the adapter that reads the shell's places and copy
 * (`usePlaceLayer`), the world's mode (`WorldModeContext`) and the room's palette (`useRoomPalette`, the theme tokens on
 * `<html>`), and stands the HQ room at the world's centre. It wraps the room's shell in a group carrying the HQ's shared
 * place handle (landmark `hq`: Chat, Room design) and lays the board's diorama on its table. The HQ's plate is the signs
 * layer's; opening a board card is its own tagged object's (`BoardLayer`). Everything it draws is in design units, scaled
 * by `U`.
 */

import { useContext, type ReactNode } from 'react';
import { worldThemeOf } from '@builderforce/agent-world/placement';
import { useRoomPalette } from '@builderforce/stage3d';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import { StageBusContext } from '../../anchor/stageBus';
import { usePickedPiece } from './pickedPiece';
import type { WorldLayerProps } from '../worldLayers';
import { boardBands } from '../board/boardLayout';
import { sharedPlaceHandle } from '../placeHandle';
import { rowsIn } from '../placeRegistry';
import { usePlaceLayer, type PlaceLayerInput } from '../usePlaceLayer';
import { Diorama } from './Diorama';
import { HqRoom } from './HqRoom';

/** What the layer hands the HQ room, from its context reads. Pure. */
export interface HqRoomWiring {
    theme: 'light' | 'dark';
    /** The shell's tag; null when the host has no HQ row (the room stands untagged). */
    handle: ReturnType<typeof sharedPlaceHandle> | null;
    /** One band per board card; empty ⇒ no diorama. */
    bands: string[];
}

/** The room's theme: the world's background tone's, dark before the world tones are read. */
function roomTheme(world: WorldLayerProps['world']): 'light' | 'dark' {
    return world ? worldThemeOf(world.worldBg) : 'dark';
}

export function hqRoomWiring(layer: Pick<PlaceLayerInput, 'site' | 'places'>, colors: WorldLayerProps['colors'], world: WorldLayerProps['world']): HqRoomWiring {
    const hq = rowsIn(layer.site.places, 'hq');
    return {
        theme: roomTheme(world),
        handle: hq.length ? sharedPlaceHandle(hq, layer.site) : null,
        bands: boardBands(layer.places.cards.length, colors, world),
    };
}

export function HqRoomLayer({ colors, world }: WorldLayerProps) {
    const layer = usePlaceLayer();
    const { mode } = useContext(WorldModeContext);
    const palette = useRoomPalette(roomTheme(world));
    // The ONE picked piece, shared with the host's Room design tab (the mockup's `ui.piece`).
    const picked = usePickedPiece(useContext(StageBusContext), layer?.site.room, mode === 'design');
    if (!layer) return null;
    const { handle, bands } = hqRoomWiring(layer, colors, world);
    return <group scale={U}>
        <HqRoom colors={colors} palette={palette} room={layer.site.room} designing={mode === 'design'} picked={picked} furnitureCopy={layer.copy.furniture} modelCopy={layer.copy}
            tableTop={bands.length ? <Diorama bands={bands} face={colors.bg} /> : undefined}
            {...(handle ? { wrapShell: (shell: ReactNode) => <group userData={handle}>{shell}</group> } : {})} />
    </group>;
}
