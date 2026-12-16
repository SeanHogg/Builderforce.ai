import { useContext, useMemo, useRef, useState } from 'react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../../labels';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { useContainerSize, prefersReducedMotion } from '../../environment';
import { useThemeColors } from '../../scene/themeColors';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { placeWorld } from '../../compute/tasks/placement/world';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage } from '../renderer';
import { Stage } from '../Stage';
import { useStageRenderer } from '../stageHooks';

/** A host with no graph yet uses the same World placement, rig, and crowd as a reviewed repository. */
export function EmptyAgentLot({ labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS }: { labels?: KnowledgeGraphLabels | undefined }) {
    const [flat, setFlat] = useState(false);
    const nav = { nav: labels.surface.nav, zoomIn: labels.zoomIn, zoomOut: labels.zoomOut, zoomReset: labels.zoomReset };
    const factory = useContext(StageFactoryContext);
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
    return <div className="aw-empty-lot" ref={box}><div ref={setElement}>
        {renderer ? <Stage emptyLot flat={flat} nav={nav} renderer={renderer} marks={scene.model.marks} placement={scene.placement} paint={null} colors={colors}
            width={size.width} height={size.height} reducedMotion={prefersReducedMotion()} selected={null} onSelect={() => {}} /> : null}
    </div><button className="aw-flat aw-btn" type="button" aria-pressed={flat} onClick={() => setFlat(!flat)}>
        {flat ? labels.surface.scene.view3d : labels.surface.scene.viewFlat}
    </button></div>;
}
