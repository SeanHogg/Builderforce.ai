import { useContext, useMemo } from 'react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../../labels';
import { SessionsHere } from '../../viewSpec/sessions/SessionList';
import { TownsHere } from '../../viewSpec/TownList';
import { WorldRigContext } from '../../viewSpec/worldGraph';
import { Stage } from '../Stage';
import { useCityMoves } from '../world/build/useCityMoves';
import { emptyLotScene } from './emptyLotScene';
import { useOwnStage } from './useOwnStage';

/**
 * A host with no graph yet uses the same World placement, rig, and crowd as a reviewed repository. Its controls are the
 * shell's ONE rail: the lot publishes its rig (with its own Flat / 3D switch) through the shell's rig context, and draws no
 * nav column or Flat button of its own. `inert`: a person is inside an object, and the lot waits behind it.
 */
export function EmptyAgentLot({ labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS, inert = false }: { labels?: KnowledgeGraphLabels | undefined; inert?: boolean }) {
    const { box, setThemed, renderer, publish, view } = useOwnStage(useContext(WorldRigContext));
    const moved = useCityMoves('');
    const scene = useMemo(() => emptyLotScene(moved), [moved]);
    return <div className="aw-empty-lot" ref={box} inert={inert}><div ref={setThemed}>
        {renderer ? <WorldRigContext.Provider value={publish}>
            <Stage emptyLot {...view} renderer={renderer} marks={scene.model.marks} placement={scene.placement} paint={null}
                selected={null} onSelect={() => {}} description={labels.regionLabel} />
        </WorldRigContext.Provider> : null}
        {renderer && renderer.kind !== 'webgl' ? <div className="aw-sessions-flat"><SessionsHere /><TownsHere /></div> : null}
    </div></div>;
}
