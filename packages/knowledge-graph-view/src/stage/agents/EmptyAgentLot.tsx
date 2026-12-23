import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../../labels';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { useContainerSize, prefersReducedMotion } from '../../environment';
import { useThemeColors } from '../../scene/themeColors';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { placeWorld } from '../../compute/tasks/placement/world';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { WorldRigContext, type RigChrome } from '../../viewSpec/worldGraph';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage } from '../renderer';
import { Stage } from '../Stage';
import { useStageRenderer } from '../stageHooks';

/**
 * A host with no graph yet uses the same World placement, rig, and crowd as a reviewed repository. Its controls are the
 * shell's ONE rail: the lot publishes its rig (with its own Flat / 3D switch) through the shell's rig context, and draws no
 * nav column or Flat button of its own.
 */
export function EmptyAgentLot({ labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS }: { labels?: KnowledgeGraphLabels | undefined }) {
    const [flat, setFlat] = useState(false);
    const factory = useContext(StageFactoryContext);
    const shellPublish = useContext(WorldRigContext);
    // The stage hosts' ONE renderer lifecycle: made in an effect and disposed by that effect's cleanup, so a remount
    // (StrictMode, a re-shown lot) never draws with a renderer its own cleanup disposed. A host without WebGL gets the no-op stage.
    const renderer = useStageRenderer(() => factory() ?? createNoopStage());
    const box = useRef<HTMLDivElement>(null);
    const [element, setElement] = useState<HTMLDivElement | null>(null);
    const size = useContainerSize(box);
    const colors = useThemeColors(element);
    const scene = useMemo(() => {
        const model = buildStageModel(EMPTY_GRAPH);
        const placement = placeWorld(EMPTY_GRAPH, model, { graph: 0, generation: model.marks.generation, camera: 'world', drill: null,
            viewportBand: 0, pins: [], pathId: null, unfolded: null, lod: 0 });
        // Frame the meeting area and its ring of destinations on a board with no code districts.
        if (placement.rig.view) placement.rig.view.radius = 11 * U;
        return { model, placement };
    }, []);
    // The lot's rig, with its Flat / 3D switch, goes to the shell's rail (the RigChrome's own flat / setFlat).
    const noWebgl = !renderer || renderer.kind !== 'webgl';
    const publish = useCallback((chrome: RigChrome | null) => shellPublish?.(chrome && { ...chrome, flat, setFlat, ...(noWebgl ? { noWebgl } : {}) }), [shellPublish, flat, noWebgl]);
    return <div className="aw-empty-lot" ref={box}><div ref={setElement}>
        {renderer ? <WorldRigContext.Provider value={shellPublish ? publish : null}>
            <Stage emptyLot flat={flat} renderer={renderer} marks={scene.model.marks} placement={scene.placement} paint={null} colors={colors}
                width={size.width} height={size.height} reducedMotion={prefersReducedMotion()} selected={null} onSelect={() => {}} description={labels.regionLabel} />
        </WorldRigContext.Provider> : null}
    </div></div>;
}
