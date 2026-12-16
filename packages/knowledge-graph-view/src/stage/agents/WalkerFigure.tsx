/**
 * "Your" figure in the third-person walk (WP-I's walker, M:3651): the same jointed body as every agent, standing where
 * the rig's walker stands (`rigOf(bus).walker`: x/z, the camera's heading in degrees, moving) and playing the walk
 * cycle while it moves. No walker (Look / Design, or not at the world level), no figure. One instanced draw.
 */
import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { FIGURE_SCALE, IDLE_PHASE_RATE, WALK_PHASE_RATE, limbsFor } from '@builderforce/agent-world/stage';
import { rigOf } from '@builderforce/stage3d/kit';
import { AVATAR_PART_COUNT, composeAvatarParts } from '@builderforce/stage3d/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import type { WorldColors } from '../../scene/themeColors';
import { StageBusContext } from '../anchor/stageBus';
import { worldMaterial } from '../world/worldMaterial';
import { figurePartColours } from './figureColours';

const UP = new Vector3(0, 1, 0);
const MAX_STEP_S = 0.1;
const scratch = { root: new Matrix4(), q: new Quaternion(), v: new Vector3(), s: new Vector3() };

/** The figure's yaw for the rig's heading: the camera looks along its heading, and the walker faces the same way. */
export const walkerYaw = (headingDeg: number): number => (headingDeg * Math.PI) / 180;

export function WalkerFigure({ world, reducedMotion, shadows }: { world: WorldColors; reducedMotion: boolean; shadows: boolean }) {
    const bus = useContext(StageBusContext);
    const invalidate = useThree((state) => state.invalidate);
    const mesh = useMemo(() => {
        const figure = new InstancedMesh(new BoxGeometry(1, 1, 1), worldMaterial(), AVATAR_PART_COUNT);
        figure.name = 'world-walker-figure';
        figure.frustumCulled = false;
        figure.visible = false;
        return figure;
    }, []);
    useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }, [mesh]);
    useEffect(() => { mesh.castShadow = shadows; mesh.receiveShadow = shadows; }, [mesh, shadows]);
    // "You" wear the world's focus tone (the mockup's own-figure colour has no token of its own).
    useEffect(() => {
        figurePartColours(world.worldFocus).forEach((colour, part) => mesh.setColorAt(part, colour));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        invalidate();
    }, [mesh, world, invalidate]);
    const phase = useRef(0);

    useFrame((state, delta) => {
        const walker = bus ? rigOf(bus)?.walker ?? null : null;
        mesh.visible = !!walker;
        if (!walker) return;
        const dt = Math.min(delta, MAX_STEP_S);
        phase.current += dt * (walker.moving ? WALK_PHASE_RATE : IDLE_PHASE_RATE);
        const limbs = limbsFor(walker.moving ? 'walking' : 'idle', phase.current, state.clock.elapsedTime, reducedMotion);
        const { root, q, v, s } = scratch;
        root.compose(v.set(walker.x, 0, walker.z), q.setFromAxisAngle(UP, walkerYaw(walker.heading)), s.setScalar(U));
        composeAvatarParts(root, { limbs, drop: limbs.drop, scale: FIGURE_SCALE }, (part, matrix) => mesh.setMatrixAt(part, matrix));
        mesh.instanceMatrix.needsUpdate = true;
        if (walker.moving && !reducedMotion) invalidate();
    });

    return <primitive object={mesh} />;
}
