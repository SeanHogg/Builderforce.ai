/**
 * The inside of an object, standing over the dimmed World: its parts as rooms, or its flow as the ONE sequence diagram. It is a
 * second `Stage` and not another level of the city's: an object can be entered where there is no city (the empty lot), and the
 * World behind it must stay exactly as it was. Its canvas is clear and draws only when something changes, as every stage's does.
 *
 * The World's own people, places and activity are not in here, so their contexts are closed round it. Its camera reaches the
 * shell's ONE rail. With no WebGL nothing is drawn: the panel's lists are the whole of it.
 */
import { useMemo, useRef } from 'react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../../labels';
import type { Diagram } from '../../surface/diagrams/model';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldCopyTypes';
import { frameOfPart, verdictOf, wordsOf } from '../../viewSpec/interior/interiorLevel';
import type { InteriorScene } from '../../viewSpec/interior/useWorldInterior';
import { WorldActivityContext } from '../../viewSpec/worldActivity';
import { WorldGraphContext, type WorldGraph } from '../../viewSpec/worldGraph';
import { WorldModeContext, type WorldModeValue } from '../../viewSpec/worldMode';
import { useOwnStage } from '../agents/useOwnStage';
import { diagramKey, placeDiagram } from '../host/diagramPlacement';
import { Stage } from '../Stage';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../world/hq/siteContext';
import { partKey, partOfKey, placeParts, type PartRoom } from './partsPlacement';

/** The chosen step is drawn over the same diagram: new lines, the same marks and the same camera. */
function useFlowScene(scene: InteriorScene, labels: KnowledgeGraphLabels, generation: () => number) {
    const { diagram } = scene.level;
    const on = scene.tab === 'flow';
    const base = useMemo(() => {
        if (!on) return null;
        // The counts are already in each step's words, where a zero and "not counted" can be told apart.
        const model: Diagram = { nodes: diagram.nodes.map(({ id, label, kind }) => ({ id, label, kind })), edges: diagram.edges.map(({ from, to, kind, label, measured }) => ({ from, to, kind, label, measured })) };
        return { model, ...placeDiagram({ id: 'sequenceDiagram', model }, labels, generation()) };
    }, [on, diagram, labels, generation]);
    return useMemo(() => {
        if (!base || scene.step === null) return base;
        const { placement } = placeDiagram({ id: 'sequenceDiagram', model: base.model }, labels, base.marks.generation, scene.step);
        return { ...base, placement };
    }, [base, labels, scene.step]);
}

function usePartsScene({ level, source, tab }: InteriorScene, copy: AgentWorldCopy, generation: () => number) {
    const on = tab !== 'flow';
    return useMemo(() => {
        if (!on) return null;
        const words = wordsOf(source);
        const says = { fail: copy.insideFail, advice: copy.insideAdvice, unknown: copy.insideUnknown, pass: copy.insidePass };
        const rooms = level.parts.map((part): PartRoom => {
            const verdict = verdictOf(level.checks, part.id);
            return { part, name: words(part.name), detail: part.detail ? words(part.detail) : '', enterable: frameOfPart(level, part.id, source) !== null, verdict, says: verdict ? says[verdict] : '' };
        });
        return placeParts(rooms, level.name, generation());
    }, [on, level, source, copy, generation]);
}

const NO_PLACES: WorkspaceSiteValue['places'] = [];
const nowhere = () => undefined;
/** Nobody walks or furnishes in here, whatever they were doing outside. */
const LOOK: WorldModeValue = { mode: 'look', setMode: nowhere };

export function InteriorStage({ scene, shell, labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS, copy }: {
    scene: InteriorScene; shell: WorldGraph; labels?: KnowledgeGraphLabels | undefined; copy: AgentWorldCopy;
}) {
    const { box, setThemed, renderer, publish, view } = useOwnStage(scene.publishRig);
    // Each drawing is a new generation: the stage never mixes one's marks with another's places.
    const count = useRef(0);
    const generation = useRef(() => (count.current += 1)).current;
    const flow = useFlowScene(scene, labels, generation);
    const parts = usePartsScene(scene, copy, generation);
    const drawn = flow ?? parts;
    const inFlow = flow !== null;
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
