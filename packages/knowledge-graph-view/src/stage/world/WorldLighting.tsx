/**
 * The world's light and air (the design's M:1538-1541 and M:1714, M:2830): a hemisphere light, ONE shadow-casting sun at
 * the design's position, and the scene fog in `--stage-fog`. Intensities come from `worldPalette(theme)` (dark 1.45 / 1.7,
 * light 1.3 / 1.9); colours from the world tokens. The custom-shader surfaces read the same sun (`lighting.ts`) and the
 * same fog (its fog chunks), so the lit landmarks and the code marks agree.
 */

import { useEffect, useLayoutEffect, useMemo, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { DirectionalLight, Fog, HemisphereLight } from 'three';
import { worldPalette, type WorldThemeName } from '@builderforce/agent-world/placement';
import { useRigFrame } from '@builderforce/stage3d/stage';
import { OPEN_FOG, SUN_POSITION, SUN_SHADOW, poseDistance, stepWorldFog } from '../lighting';
import { U } from '../../compute/tasks/placement/levelGeometry';

export interface WorldLights { hemisphere: HemisphereLight; sun: DirectionalLight }

export interface WorldLightColors { sky: string; skyGround: string; sun: string }

/** The two lights, posed in stage units (`U` per mockup unit), the sun's shadow frustum round the plaza. */
export function createWorldLights(): WorldLights {
    const hemisphere = new HemisphereLight();
    hemisphere.name = 'world-hemisphere';
    const sun = new DirectionalLight();
    sun.name = 'world-sun';
    sun.position.set(SUN_POSITION[0] * U, SUN_POSITION[1] * U, SUN_POSITION[2] * U);
    sun.target.position.set(0, 0, 0);
    const shadow = sun.shadow.camera;
    shadow.left = -SUN_SHADOW.extent * U; shadow.right = SUN_SHADOW.extent * U;
    shadow.top = SUN_SHADOW.extent * U; shadow.bottom = -SUN_SHADOW.extent * U;
    shadow.near = SUN_SHADOW.near * U; shadow.far = SUN_SHADOW.far * U;
    shadow.updateProjectionMatrix();
    sun.shadow.bias = SUN_SHADOW.bias;
    sun.shadow.normalBias = SUN_SHADOW.normalBias * U;
    return { hemisphere, sun };
}

/** Theme colours and intensities onto the lights; the sun casts only when shadows are on, at the quality's map size. */
export function applyWorldLights(lights: WorldLights, colors: WorldLightColors, theme: WorldThemeName, shadowMapSize: number): void {
    const palette = worldPalette(theme);
    lights.hemisphere.color.set(colors.sky);
    lights.hemisphere.groundColor.set(colors.skyGround);
    lights.hemisphere.intensity = palette.hemisphereIntensity;
    lights.sun.color.set(colors.sun);
    lights.sun.intensity = palette.sunIntensity;
    lights.sun.castShadow = shadowMapSize > 0;
    if (shadowMapSize > 0 && lights.sun.shadow.mapSize.x !== shadowMapSize) {
        lights.sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
        // The map is reallocated at the new size on the next shadow pass.
        lights.sun.shadow.map?.dispose();
        lights.sun.shadow.map = null;
    }
}

export function WorldLighting({ colors, theme, shadowMapSize }: { colors: WorldLightColors; theme: WorldThemeName; shadowMapSize: number }) {
    const lights = useMemo(createWorldLights, []);
    const invalidate = useThree((state) => state.invalidate);
    useLayoutEffect(() => {
        applyWorldLights(lights, colors, theme, shadowMapSize);
        invalidate();
    }, [lights, colors, theme, shadowMapSize, invalidate]);
    useEffect(() => () => { lights.sun.shadow.dispose(); lights.sun.dispose(); lights.hemisphere.dispose(); }, [lights]);
    return <>
        <primitive object={lights.hemisphere} dispose={null} />
        <primitive object={lights.sun} dispose={null} />
        <primitive object={lights.sun.target} dispose={null} />
    </>;
}

/**
 * When the fog band is written in a frame: after the rig poses the camera (priority 0) and before the stage draws
 * (priority 1), so the band is always THIS frame's camera distance, never the last frame's or a guess.
 */
export const FOG_FRAME_PRIORITY = 0.5;

/** A scene fog in `color`, open (nothing fogged) until its first band is written. */
export function createWorldFog(color: string): Fog {
    return new Fog(color, OPEN_FOG.near, OPEN_FOG.far);
}

/**
 * The scene fog in `--stage-fog`, held at the design's band past the camera's target whatever the camera height. It starts
 * closed in (the site still loading) and lifts once when the world first shows (`lift` outlives a drill and back); it asks
 * for its own frames until the lift lands.
 */
export function WorldFog({ color, lift, reducedMotion }: { color: string; lift: RefObject<number>; reducedMotion: boolean }) {
    const scene = useThree((state) => state.scene);
    const invalidate = useThree((state) => state.invalidate);
    const rig = useRigFrame();
    const fog = useMemo(() => createWorldFog(color), []); // eslint-disable-line react-hooks/exhaustive-deps
    useLayoutEffect(() => { fog.color.set(color); invalidate(); }, [fog, color, invalidate]);
    useLayoutEffect(() => {
        const previous = scene.fog;
        scene.fog = fog;
        invalidate();
        return () => { scene.fog = previous; invalidate(); };
    }, [scene, fog, invalidate]);
    // Between the rig's pose and the stage's draw (a priority above 0 also keeps r3f from drawing on its own: the stage
    // draws). Under the rig, no pose yet keeps the fog open (never the canvas's default camera); without a rig, the
    // camera's own distance from the origin.
    useFrame((state, delta) => {
        const distance = rig ? poseDistance(rig.current.pose) : state.camera.position.length();
        // A failing rig is reported by the stage's draw; the fog never spins frames on it.
        if (stepWorldFog(fog, lift, distance, delta, reducedMotion, U) && !rig?.current.error) state.invalidate();
    }, FOG_FRAME_PRIORITY);
    return null;
}
