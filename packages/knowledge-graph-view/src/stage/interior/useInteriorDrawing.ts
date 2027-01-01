/**
 * What stands inside an object, placed for the stage: its flow as the ONE sequence diagram, else its parts as rooms. A board
 * change hands over a new level every time; the drawing is a new one only when something that is drawn differs, because the
 * stage moves its marks (no captions, no picking meanwhile) for every new placement.
 */
import { useMemo, useRef } from 'react';
import type { KnowledgeGraphLabels } from '../../labels';
import type { Diagram } from '../../surface/diagrams/model';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldCopyTypes';
import { frameOfPart, verdictOf, wordsOf } from '../../viewSpec/interior/interiorLevel';
import type { InteriorScene } from '../../viewSpec/interior/useWorldInterior';
import { placeDiagram } from '../host/diagramPlacement';
import { interiorCacheKey, interiorCamera, placeParts, type PartRoom } from './partsPlacement';

type DrawnScene = Pick<InteriorScene, 'level' | 'source' | 'tab' | 'step'>;

/** `next`, as the same object for as long as it says the same. Plain data only. */
function useByContent<T>(next: T): T {
    const text = useMemo(() => JSON.stringify(next), [next]);
    return useMemo(() => JSON.parse(text) as T, [text]);
}

/** The chosen step is drawn over the same diagram: new lines, the same marks and the same camera. */
function useFlowDrawing({ level, tab, step }: DrawnScene, labels: KnowledgeGraphLabels, generation: () => number) {
    const { diagram, frame } = level;
    const on = tab === 'flow';
    const content = useByContent(useMemo(() => {
        if (!on) return null;
        // The counts are already in each step's words, where a zero and "not counted" can be told apart.
        const model: Diagram = { nodes: diagram.nodes.map(({ id, label, kind }) => ({ id, label, kind })), edges: diagram.edges.map(({ from, to, kind, label, measured }) => ({ from, to, kind, label, measured })) };
        return { camera: interiorCamera('flow', frame), model };
    }, [on, diagram, frame]));
    const base = useMemo(() => {
        if (!content) return null;
        const turn = generation();
        const place = (lit?: number) => {
            const scene = placeDiagram({ id: 'sequenceDiagram', model: content.model }, labels, turn, lit);
            return { ...scene, placement: { ...scene.placement, cacheKey: interiorCacheKey(turn, content.camera) } };
        };
        return { drawn: place(), place };
    }, [content, labels, generation]);
    return useMemo(() => {
        if (!base || step === null) return base?.drawn ?? null;
        return { ...base.drawn, placement: base.place(step).placement };
    }, [base, step]);
}

function usePartsDrawing({ level, source, tab }: DrawnScene, copy: AgentWorldCopy, generation: () => number) {
    const on = tab !== 'flow';
    const content = useByContent(useMemo(() => {
        if (!on) return null;
        const words = wordsOf(source);
        const says = { fail: copy.insideFail, advice: copy.insideAdvice, unknown: copy.insideUnknown, pass: copy.insidePass };
        const rooms = level.parts.map((part): PartRoom => {
            const { id, icon, filled, name, detail } = part;
            const verdict = verdictOf(level.checks, id);
            return { part: { id, icon, filled }, name: words(name), detail: detail ? words(detail) : '', enterable: frameOfPart(level, id, source) !== null, verdict, says: verdict ? says[verdict] : '' };
        });
        return { camera: interiorCamera('parts', level.frame), name: level.name, rooms };
    }, [on, level, source, copy]));
    return useMemo(() => content && placeParts(content.rooms, content.name, generation(), content.camera), [content, generation]);
}

export function useInteriorDrawing(scene: DrawnScene, labels: KnowledgeGraphLabels, copy: AgentWorldCopy) {
    // Each drawing is a new generation: the stage never mixes one's marks with another's places.
    const count = useRef(0);
    const generation = useRef(() => (count.current += 1)).current;
    const flow = useFlowDrawing(scene, labels, generation);
    const parts = usePartsDrawing(scene, copy, generation);
    return { drawn: flow ?? parts, inFlow: flow !== null };
}
