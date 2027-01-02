/**
 * The stage's World, built in steps (`stagedBuild.ts`), for what is inside the canvas. It stands inside it so that the step the stage
 * draws and the layers of that step come in one commit. When the last frame had everything in it, the canvas says since when
 * (`data-stage-built-at`): from then on nothing more appears by itself.
 */

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import type { Group } from 'three';
import { now } from '@builderforce/stage3d/kit';
import { useRenderTrace } from '../../renderTrace';
import { BuiltContext, NOTHING_BUILT, WHOLE_BUILT } from './buildSteps';
import { StagedBuild } from './stagedBuild';

const StagedBuildContext = createContext<StagedBuild | null>(null);

/** The build of the stage around the caller. */
export function useStagedBuild(): StagedBuild {
    const build = useContext(StagedBuildContext);
    if (!build) throw new Error('stage: useStagedBuild outside a StagedBuildProvider');
    return build;
}

/** The group of a step's layers, by the name it has in the scene. */
const partName = (step: number) => `world-step-${step}`;

/** `steps`: building the World in steps is worth a frame for each. */
export function StagedBuildProvider({ world, steps, children }: { world: boolean; steps: boolean; children: ReactNode }) {
    const get = useThree((state) => state.get);
    const trace = useRenderTrace(), latestTrace = useRef(trace);
    latestTrace.current = trace;
    const [state, setState] = useState(NOTHING_BUILT);
    const build = useMemo(() => new StagedBuild({
        shaders: (of) => {
            const { gl, scene, camera } = get();
            return {
                compile: () => (of === 'scene' ? [scene] : scene.getObjectsByProperty('name', partName(of))).flatMap((part) => [...gl.compile(part, camera, scene)]),
                isReady: (material) => (gl.properties.get(material) as { currentProgram?: { isReady(): boolean } } | undefined)?.currentProgram?.isReady() ?? true,
            };
        },
        invalidate: () => get().invalidate(),
        changed: setState,
        whole: (yes) => {
            const { dataset } = get().gl.domElement;
            if (yes) dataset.stageBuiltAt = String(now()); else delete dataset.stageBuiltAt;
        },
        failed: (error) => latestTrace.current('WebGL shader warmup failed', undefined, error),
    }), [get]);
    useLayoutEffect(() => { build.show(world, steps); }, [build, world, steps]);
    useEffect(() => {
        get().invalidate();
        return () => build.dispose();
    }, [build, get]);
    return <StagedBuildContext.Provider value={build}>
        <BuiltContext.Provider value={world && steps ? state : WHOLE_BUILT}>{children}</BuiltContext.Provider>
    </StagedBuildContext.Provider>;
}

/** What belongs to `step`: not in the scene before it, and hidden until the step is on show. */
export function BuildPart({ step, children }: { step: number; children: ReactNode }) {
    const { mounted, shown } = useContext(BuiltContext), group = useRef<Group>(null), onShow = shown >= step;
    // What points at objects measures them before the frame that draws them: they are where they stand by then.
    useLayoutEffect(() => { if (onShow) group.current?.updateWorldMatrix?.(true, true); }, [onShow]);
    return mounted >= step ? <group ref={group} name={partName(step)} visible={onShow}>{children}</group> : null;
}

/** Stands after the World's layers, and tells the build that they are in the scene. */
export function BuildStands() {
    const build = useContext(StagedBuildContext), built = useContext(BuiltContext);
    useLayoutEffect(() => {
        build?.stands(built);
        return () => build?.stands(null);
    }, [build, built]);
    return null;
}
