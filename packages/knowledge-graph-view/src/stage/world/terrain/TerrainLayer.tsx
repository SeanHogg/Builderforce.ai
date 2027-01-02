/**
 * The ground the World stands on (`worldLayers.ts`, id `terrain`): the island with its coast and the sea round it, one draw in vertex
 * colours that fades into the fog, and the scenery on it (`sceneryLayout.ts`), one instanced mesh per shape. As in the design, the
 * ground shows its colours as they are and a tree carries its own patch of shade: neither takes part in the sun's shadow. The ground
 * lies a hair below y = 0 and is drawn before the backdrop planes, so the districts' bands and roads always paint over it. In Design
 * mode a dashed line marks where dry land ends. A weak device gets less scenery or none, and looking straight down hides it: from
 * there a tree is a dot that only covers what is under it. What people put down themselves is drawn on every device and in every view.
 */

import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { ThemeColors, WorldColors } from '../../../scene/themeColors';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { SCENERY_STEP } from '../buildSteps';
import { useLineSet } from '../construction/dashed';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { InstancedSolids } from '../solids/InstancedSolids';
import { BuildPart } from '../StagedBuildProvider';
import type { WorldLayerProps } from '../worldLayers';
import { useUnlitMaterial } from '../worldMaterial';
import { readWorldDevice } from '../worldQuality';
import { groundGeometry, shorelineSegments } from './groundMesh';
import { CityScenery } from './CityScenery';
import { sceneryLevel } from './sceneryLayout';
import { useDecorations, useScenery } from './useSceneryGround';
import { WET_SAND } from './worldTerrain';

/** How far below y = 0 the ground lies: under the roads and plates, never fighting them. */
const GROUND_DROP = 0.02;
/** Drawn first: before the backdrop planes (-1). */
const GROUND_RENDER_ORDER = -2;
const GROUND_SURFACE = { vertexColors: true } as const;

function Ground({ tones }: { tones: WorldColors }) {
    const geometry = useMemo(() => groundGeometry(tones), [tones]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    const material = useUnlitMaterial(GROUND_SURFACE);
    return <mesh name="world-ground" geometry={geometry} material={material} position-y={-GROUND_DROP} renderOrder={GROUND_RENDER_ORDER} />;
}

/** The dashes' length, and how high above the ground the line lies. */
const SHORE_DASH = 1, SHORE_LINE_Y = 0.06;

function Shoreline({ color }: { color: string }) {
    const segments = useMemo(() => shorelineSegments(WET_SAND, SHORE_LINE_Y), []);
    const line = useLineSet(segments, color, SHORE_DASH, 'world-shoreline');
    return line ? <primitive object={line} dispose={null} /> : null;
}

/** Below this share of their height, things on the stage are drawn flat (`StageBus.extrudeScale`). */
const FLAT_BELOW = 0.3;

/** A group that is drawn only while the view has height, or `always`. It is read as the stage draws, so a tilt never renders React again. */
function useUprightOnly(bus: StageBus | null, always: boolean) {
    const group = useRef<Group>(null);
    useLayoutEffect(() => {
        if (!bus) return undefined;
        const show = () => { if (group.current) group.current.visible = always || bus.extrudeScale() >= FLAT_BELOW; };
        show();
        bus.invalidate();
        return bus.onFrame(show);
    }, [always, bus]);
    return group;
}

/** The island's own scenery. Nobody moves what they do not see, so while Build is on it is drawn from above as well. */
function Scenery({ colors, tones }: { colors: ThemeColors; tones: WorldColors }) {
    const building = useContext(WorkspaceSiteContext)?.build?.tool != null;
    const upright = useUprightOnly(useContext(StageBusContext), building);
    const level = useMemo(() => sceneryLevel(readWorldDevice(false)), []);
    const solids = useScenery(level);
    return <group ref={upright}>
        <InstancedSolids name="world-scenery" solids={solids} tones={tones} shadow="none" />
        {level === 'off' ? null : <CityScenery colors={colors} world={tones} />}
    </group>;
}

/** What people put down is drawn in every view: one mesh for each shape of it, and none where there is nothing. */
function Decorations({ tones }: { tones: WorldColors }) {
    const solids = useDecorations();
    return <InstancedSolids name="world-decorations" solids={solids} tones={tones} shadow="none" />;
}

export function TerrainLayer({ colors, world }: WorldLayerProps) {
    const { mode } = useContext(WorldModeContext);
    if (!world) return null;
    return <group scale={U}>
        <Ground tones={world} />
        {mode === 'design' ? <Shoreline color={world.foam} /> : null}
        <BuildPart step={SCENERY_STEP}>
            <Scenery colors={colors} tones={world} />
            <Decorations tones={world} />
        </BuildPart>
    </group>;
}
