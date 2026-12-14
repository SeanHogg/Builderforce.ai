import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { useContainerSize, prefersReducedMotion } from '../../environment';
import { useThemeColors } from '../../scene/themeColors';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { placeWorld } from '../../compute/tasks/placement/world';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage } from '../renderer';
import { Stage } from '../Stage';

/** A host with no graph yet uses the same World placement, rig, and crowd as a reviewed repository. */
export function EmptyAgentLot() {
    const factory = useContext(StageFactoryContext);
    const renderer = useMemo(() => factory() ?? createNoopStage(), [factory]);
    useEffect(() => () => renderer.dispose(), [renderer]);
    const box = useRef<HTMLDivElement>(null);
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const size = useContainerSize(box);
    const colors = useThemeColors(element);
    const scene = useMemo(() => {
        const model = buildStageModel(EMPTY_GRAPH);
        const placement = placeWorld(EMPTY_GRAPH, model, { graph: 0, generation: model.marks.generation, camera: 'world', drill: null,
            viewportBand: 0, pins: [], pathId: null, unfolded: null, lod: 0 });
        return { model, placement };
    }, []);
    return <div className="aw-empty-lot" ref={box}><div ref={setElement}>
        <Stage emptyLot renderer={renderer} marks={scene.model.marks} placement={scene.placement} paint={null} colors={colors}
            width={size.width} height={size.height} reducedMotion={prefersReducedMotion()} selected={null} onSelect={() => {}} />
    </div></div>;
}
