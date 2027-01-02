/**
 * The world's ONE composition root (the fidelity inventory's integration contract): inside the stage's canvas it mounts
 * the light rig, and at the world level the fog, then every layer of the registry (`worldLayers.ts`, the ground among them) in
 * order. The lights stay on every placement, so a lit layer that keeps its place in another view (the crowd) still reads;
 * fog, ground and shadows are the world level's alone. Colours come from the world tokens (`useWorldColors`, re-read when
 * the theme flips) and the theme's tones.
 */

import { useContext, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { worldThemeOf } from '@builderforce/agent-world/placement';
import { useWorldColors, type ThemeColors } from '../../scene/themeColors';
import type { ActivityLayout } from '../agents/AgentLayer';
import { WorldFog, WorldLighting } from './WorldLighting';
import { stepOf } from './buildSteps';
import { BuildPart, BuildStands } from './StagedBuildProvider';
import { layersFor, type WorldLayerProps } from './worldLayers';
import type { WorldQuality } from './worldQuality';
import { StageBusContext } from '../anchor/stageBus';
import { useWorldSelected } from '../interaction/worldSelection';
import { useCityOnShow } from './worldFile/cityOnShow';

export interface WorldSceneProps {
    /** The placement is the world level (the city top, not a drill or another view). */
    world: boolean;
    colors: ThemeColors;
    crowd: ActivityLayout | null;
    reducedMotion: boolean;
    quality: WorldQuality;
}

export function WorldScene({ world, colors, crowd, reducedMotion, quality }: WorldSceneProps) {
    const canvas = useThree((state) => state.gl.domElement);
    const tones = useWorldColors(canvas);
    // The fog lifts once, the first time the world shows; a drill and back keeps it clear.
    const lift = useRef(reducedMotion ? 1 : 0);
    const shadows = world && quality.shadows;
    // The interaction layer's pick, for every layer (the figures ring the selected agent).
    const selected = useWorldSelected(useContext(StageBusContext));
    useCityOnShow(world);
    const layer: WorldLayerProps = { colors, world: tones, crowd, reducedMotion, shadows, selected };
    // One object per tone change: the lights re-apply (and ask for a frame) only when a tone does, not on every render.
    const sky = tones?.lightSky, skyGround = tones?.lightGround;
    const lights = useMemo(() => (sky && skyGround ? { sky, skyGround, sun: sky } : null), [sky, skyGround]);
    return <>
        {tones && lights && <WorldLighting colors={lights}
            theme={worldThemeOf(tones.worldBg)} shadowMapSize={shadows ? quality.shadowMapSize : 0} />}
        {tones && world && <WorldFog color={tones.fog} lift={lift} reducedMotion={reducedMotion} />}
        {layersFor(world).map(({ id, scope, Component }) => (scope === 'stage' ? <Component key={id} {...layer} />
            : <BuildPart key={id} step={stepOf({ id })}><Component {...layer} /></BuildPart>))}
        {tones && world && <BuildStands />}
    </>;
}
