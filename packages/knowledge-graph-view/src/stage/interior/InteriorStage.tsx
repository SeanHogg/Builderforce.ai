/**
 * The inside of an object, standing over the dimmed World: its parts as rooms, or its flow as the ONE sequence diagram. It is a
 * second `Stage` and not another level of the city's: an object can be entered where there is no city (the empty lot), and the
 * World behind it must stay exactly as it was. Its canvas is clear and draws only when something changes, as every stage's does.
 *
 * The World's own people, places and activity are not in here, so their contexts are closed round it. Its camera reaches the
 * shell's ONE rail. With no WebGL nothing is drawn: the panel's lists are the whole of it.
 */
import { useMemo } from 'react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../../labels';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldCopyTypes';
import type { InteriorScene } from '../../viewSpec/interior/useWorldInterior';
import { WorldActivityContext } from '../../viewSpec/worldActivity';
import { WorldGraphContext, type WorldGraph } from '../../viewSpec/worldGraph';
import { WorldModeContext, type WorldModeValue } from '../../viewSpec/worldMode';
import { useOwnStage } from '../agents/useOwnStage';
import { diagramKey } from '../host/diagramPlacement';
import { Stage } from '../Stage';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../world/hq/siteContext';
import { partKey, partOfKey } from './partsPlacement';
import { useInteriorDrawing } from './useInteriorDrawing';

const NO_PLACES: WorkspaceSiteValue['places'] = [];
const nowhere = () => undefined;
/** Nobody walks or furnishes in here, whatever they were doing outside. */
const LOOK: WorldModeValue = { mode: 'look', setMode: nowhere };

export function InteriorStage({ scene, shell, labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS, copy }: {
    scene: InteriorScene; shell: WorldGraph; labels?: KnowledgeGraphLabels | undefined; copy: AgentWorldCopy;
}) {
    const { box, setThemed, renderer, publish, view } = useOwnStage(scene.publishRig);
    const { drawn, inFlow } = useInteriorDrawing(scene, labels, copy);
    const { step, level, chosen, leave } = scene;
    const selected = inFlow ? (step === null ? null : diagramKey(level.diagram.edges[step]?.to ?? '')) : chosen === null ? null : partKey(chosen);
    const nodeOfKey = (key: string) => key.slice(diagramKey('').length);
    const graph = useMemo<WorldGraph>(() => ({ ...shell, publishRig: publish ?? nowhere }), [shell, publish]);
    const site = useMemo<WorkspaceSiteValue>(() => ({
        places: NO_PLACES, openPlace: nowhere, pickPlace: nowhere, interior: { can: () => false, enter: nowhere, leave },
    }), [leave]);
    const webgl = !!renderer && renderer.kind === 'webgl';
    return <div className="aw-inside-stage" ref={box} data-testid="agent-world-inside-stage" data-drawn={webgl ? scene.tab : 'none'}><div ref={setThemed}>
        {webgl && drawn ? <WorldActivityContext.Provider value={null}><WorkspaceSiteContext.Provider value={site}><WorldGraphContext.Provider value={graph}>
            <WorldModeContext.Provider value={LOOK}>
                <Stage emptyLot {...view} renderer={renderer} marks={drawn.marks} placement={drawn.placement} paint={drawn.paint}
                    selected={selected} description={fillTemplate(copy.insideStage, { name: level.name })}
                    onSelect={(key) => (inFlow ? scene.pickNode(nodeOfKey(key)) : scene.choose(partOfKey(key)))}
                    onDrill={(key) => (inFlow ? scene.enterNode(nodeOfKey(key)) : scene.enterPart(partOfKey(key)))}
                    onClear={scene.clear} onOut={leave} />
            </WorldModeContext.Provider>
        </WorldGraphContext.Provider></WorkspaceSiteContext.Provider></WorldActivityContext.Provider> : null}
    </div></div>;
}
