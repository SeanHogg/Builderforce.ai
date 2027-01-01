/**
 * The ground the World stands on (`worldLayers.ts`, id `terrain`): the island with its coast and the sea round it, one draw in vertex
 * colours that takes the sun's shadow and fades into the fog, and the scenery on it (`sceneryLayout.ts`), one instanced mesh per
 * shape. The ground lies a hair below y = 0 and is drawn before the backdrop planes, so the districts' bands and roads always paint
 * over it. In Design mode a dashed line marks where dry land ends. A weak device gets less scenery or none, and looking straight
 * down hides it: from there a tree is a dot that only covers what is under it.
 */

import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldColors } from '../../../scene/themeColors';
import { standsOnGround } from '../../../viewSpec/sessions/worldSessions';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { useLineSet } from '../construction/dashed';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { InstancedSolids } from '../solids/InstancedSolids';
import type { WorldLayerProps } from '../worldLayers';
import { useWorldMaterial } from '../worldMaterial';
import { readWorldDevice } from '../worldQuality';
import { groundGeometry, shorelineSegments } from './groundMesh';
import { sceneryLayout, sceneryLevel } from './sceneryLayout';
import { WET_SAND, type GroundRect } from './worldTerrain';

/** How far below y = 0 the ground lies: under the roads and plates, never fighting them. */
const GROUND_DROP = 0.02;
/** Drawn first: before the backdrop planes (-1). */
const GROUND_RENDER_ORDER = -2;
const GROUND_SURFACE = { vertexColors: true, roughness: 1 } as const;

function Ground({ tones }: { tones: WorldColors }) {
    const geometry = useMemo(() => groundGeometry(tones), [tones]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const material = useWorldMaterial(undefined, GROUND_SURFACE);
    return <mesh name="world-ground" geometry={geometry} material={material} position-y={-GROUND_DROP} renderOrder={GROUND_RENDER_ORDER} receiveShadow />;
}

/** The dashes' length, and how high above the ground the line lies. */
const SHORE_DASH = 1, SHORE_LINE_Y = 0.06;
/** The coast never moves, so its line is made once. */
const SHORELINE = shorelineSegments(WET_SAND, SHORE_LINE_Y);

function Shoreline({ color }: { color: string }) {
    const line = useLineSet(SHORELINE, color, SHORE_DASH, 'world-shoreline');
    return line ? <primitive object={line} dispose={null} /> : null;
}

/** Below this share of their height, things on the stage are drawn flat (`StageBus.extrudeScale`). */
const FLAT_BELOW = 0.3;

/** A group that is drawn only while the view has height. It is read as the stage draws, so a tilt never renders React again. */
function useUprightOnly(bus: StageBus | null) {
    const group = useRef<Group>(null);
    useLayoutEffect(() => {
        if (!bus) return undefined;
        const show = () => { if (group.current) group.current.visible = bus.extrudeScale() >= FLAT_BELOW; };
        show();
        return bus.onFrame(show);
    }, [bus]);
    return group;
}

/** The ground under every session, the person's own and those they are not in; the same list until an area changes. */
function useSessionGround(): readonly GroundRect[] {
    const sessions = useContext(WorkspaceSiteContext)?.sessions;
    const list = sessions?.list, taken = sessions?.taken;
    const rects = useMemo(() => [...(list ?? []).filter(standsOnGround).map(({ stand: { area } }) => area), ...(taken ?? [])]
        .map(({ x, y, w, h }): GroundRect => ({ x, y, w, h })), [list, taken]);
    // The list is new whenever a session is renamed or starts a run; the trees move only when the ground itself does.
    const key = JSON.stringify(rects);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => rects, [key]);
}

function Scenery({ tones, shadows }: { tones: WorldColors; shadows: boolean }) {
    const upright = useUprightOnly(useContext(StageBusContext));
    const level = useMemo(() => sceneryLevel(readWorldDevice(false)), []);
    const taken = useSessionGround();
    const solids = useMemo(() => sceneryLayout(level, taken), [level, taken]);
    return <group ref={upright}>
        <InstancedSolids name="world-scenery" solids={solids} tones={tones} shadow={shadows && level === 'full' ? 'both' : 'receive'} />
    </group>;
}

export function TerrainLayer({ world, shadows }: WorldLayerProps) {
    const { mode } = useContext(WorldModeContext);
    if (!world) return null;
    return <group scale={U}>
        <Ground tones={world} />
        {mode === 'design' ? <Shoreline color={world.foam} /> : null}
        <Scenery tones={world} shadows={shadows} />
    </group>;
}
