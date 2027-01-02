/**
 * The HQ room's world layer (`worldLayers.ts`, id `hq-room`): the adapter that reads the shell's places and copy
 * (`usePlaceLayer`), the world's mode (`WorldModeContext`) and the room's palette (`useRoomPalette`, the theme tokens on
 * `<html>`), and stands the HQ room at the world's centre. It wraps the room's shell in a group carrying the HQ's shared
 * place handle (landmark `hq`: Chat, Room design) and lays the board's diorama on its table. The HQ's plate is the signs
 * layer's; opening a board card is its own tagged object's (`BoardLayer`). Everything it draws is in design units, scaled
 * by `U`.
 */

import { useContext, useEffect, useRef, type ReactNode } from 'react';
import { worldThemeOf } from '@builderforce/agent-world/placement';
import { useRoomPalette } from '@builderforce/stage3d';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import type { AgentWorldRow, WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { frameOfView } from '../../../roomDesigner/roomView';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { hqAt } from '../build/hqAt';
import { worldCameraOf } from '../field/worldCamera';
import { HQ_BASE, hqDesignOf } from './hqLayout';
import { HQ_FLOOR_HEIGHT } from './hqShell';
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

const NO_PLACES: readonly AgentWorldRow[] = [];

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

/** Flies to what a person just chose to look at (a level, the inside of a piece) and back out with them; never on arrival. `hq`: where the room stands. */
export function useViewFraming(bus: StageBus | null, room: WorldRoom | undefined, hq: { readonly x: number; readonly z: number }): void {
    const view = room?.view;
    const at = view ? `${view.level === undefined ? '' : JSON.stringify(view.level)}|${view.inside ?? ''}` : '|';
    const live = useRef({ room, hq });
    live.current = { room, hq };
    const framed = useRef(at);
    useEffect(() => {
        if (framed.current === at) return;
        framed.current = at;
        const { room: now, hq: at0 } = live.current;
        if (!bus || !now?.view) return;
        const frame = frameOfView(hqDesignOf(now.design), now.view);
        worldCameraOf(bus).focus({ ...frame, x: at0.x + frame.x, z: at0.z + frame.z, y: HQ_BASE + HQ_FLOOR_HEIGHT / 2 + frame.y });
    }, [bus, at]);
}

export function HqRoomLayer({ colors, world }: WorldLayerProps) {
    const layer = usePlaceLayer();
    const bus = useContext(StageBusContext);
    const { mode } = useContext(WorldModeContext);
    const palette = useRoomPalette(roomTheme(world));
    // The ONE picked piece, shared with the host's Room design tab (the mockup's `ui.piece`).
    const picked = usePickedPiece(bus, layer?.site.room, mode === 'design');
    const hq = hqAt(layer?.site.places ?? NO_PLACES);
    useViewFraming(bus, layer?.site.room, hq);
    if (!layer) return null;
    const { handle, bands } = hqRoomWiring(layer, colors, world);
    return <group scale={U} position={[hq.x * U, 0, hq.z * U]}>
        <HqRoom colors={colors} palette={palette} room={layer.site.room} designing={mode === 'design'} picked={picked} furnitureCopy={layer.copy.furniture} modelCopy={layer.copy}
            tableTop={bands.length ? <Diorama bands={bands} face={colors.bg} /> : undefined}
            {...(handle ? { wrapShell: (shell: ReactNode) => <group userData={handle}>{shell}</group> } : {})} />
    </group>;
}
