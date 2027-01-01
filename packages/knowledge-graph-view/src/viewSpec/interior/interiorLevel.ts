/** Where a person is inside objects, and what stands there. Pure: the hook keeps the state, the panel and the stage draw it. */
import { anatomyDiagram, resolveAnatomyText, type AnatomyCheck, type AnatomyDiagram, type AnatomyText, type ObjectPart } from '@builderforce/creation-canvas-contract';
import type { SceneChrome, WorldCrumb } from '../worldGraph';
import type { InteriorReading, InteriorSource } from './interiorSource';

/** One step in: an object, and the parts gone through inside it (none ⇒ the object itself). */
export interface InteriorFrame {
    readonly placeId: string;
    readonly path: readonly string[];
}

export interface InteriorLevel {
    frame: InteriorFrame;
    name: string;
    parts: readonly ObjectPart[];
    /** Every part of the object, at any depth: a check or a step may be about one further in or out. */
    allParts: readonly ObjectPart[];
    /** The object's whole flow, in the reader's words. */
    diagram: AnatomyDiagram;
    checks: readonly AnatomyCheck[];
}

export type InteriorWords = Pick<InteriorSource, 'translate' | 'locale'>;

export const wordsOf = (words: InteriorWords) => (text: AnatomyText): string => resolveAnatomyText(text, words.translate, words.locale);

const idsOf = (parts: readonly ObjectPart[]): string[] => parts.flatMap((part) => [part.id, ...idsOf(part.children ?? [])]);

/** The level a frame names, or null when it is no longer there. */
export function levelOf(frame: InteriorFrame, reading: InteriorReading | null, words: InteriorWords): InteriorLevel | null {
    if (!reading) return null;
    const { parts: allParts, flow, checks } = reading.anatomy;
    let parts = allParts;
    let selected: ObjectPart | undefined;
    // Descend through direct children only. Collect descendants once, at the destination.
    let cursor = 0;
    for (const id of frame.path) {
        while (cursor < parts.length && parts[cursor]!.id !== id) cursor++;
        selected = parts[cursor];
        if (!selected?.children?.length) return null;
        parts = selected.children;
        cursor = 0;
    }
    const name = selected ? wordsOf(words)(selected.name) : reading.name;
    const about = selected ? new Set([selected.id, ...idsOf(parts)]) : null;
    return {
        frame, name, parts, allParts, diagram: anatomyDiagram(flow, words.translate, words.locale),
        checks: about ? checks.filter(({ partId }) => partId !== undefined && about.has(partId)) : checks,
    };
}

/** The ids leading to a part, itself last; null when the object has no such part. */
export function pathToPart(parts: readonly ObjectPart[], partId: string): readonly string[] | null {
    for (const part of parts) {
        if (part.id === partId) return [partId];
        const below = pathToPart(part.children ?? [], partId);
        if (below) return [part.id, ...below];
    }
    return null;
}

export function partOf(parts: readonly ObjectPart[], partId: string | null): ObjectPart | null {
    if (partId === null) return null;
    for (const part of parts) {
        const found = part.id === partId ? part : partOf(part.children ?? [], partId);
        if (found) return found;
    }
    return null;
}

/** Where entering a part leads: the object it is, else its own parts. Null for a part with nothing inside. */
export function frameOfPart(level: InteriorLevel, partId: string, source: Pick<InteriorSource, 'can' | 'placeOf'>): InteriorFrame | null {
    const part = partOf(level.allParts, partId);
    const place = part?.objectId ? source.placeOf(part.objectId) : null;
    if (place && place !== level.frame.placeId && source.can(place)) return { placeId: place, path: [] };
    if (!part?.children?.length) return null;
    return { placeId: level.frame.placeId, path: pathToPart(level.allParts, partId)! };
}

export type DiagramNodeRef = Pick<AnatomyDiagram['nodes'][number], 'partId' | 'objectId'>;

/** What a step is about: the node it arrives at, else the one it leaves, whichever has something to open. */
export function subjectOfStep({ nodes, edges }: AnatomyDiagram, step: number): DiagramNodeRef | null {
    const edge = edges[step];
    if (!edge) return null;
    let destination: DiagramNodeRef | undefined;
    let source: DiagramNodeRef | undefined;
    for (const node of nodes) {
        if (node.id === edge.to) destination = node;
        if (node.id === edge.from) source = node;
        if (destination && source) break;
    }
    if (destination?.partId !== undefined) return destination;
    if (source?.partId !== undefined) return source;
    if (destination?.objectId !== undefined) return destination;
    return source?.objectId !== undefined ? source : null;
}

/** The step a picked node stands for: the one that arrives there, else the one that leaves it. */
export function stepOfNode({ edges }: AnatomyDiagram, nodeId: string): number | null {
    const at = edges.findIndex((edge) => edge.to === nodeId);
    const step = at >= 0 ? at : edges.findIndex((edge) => edge.from === nodeId);
    return step >= 0 ? step : null;
}

/** What a part's checks add up to. Null when no rule is about it. */
export function verdictOf(checks: readonly AnatomyCheck[], partId: string): 'fail' | 'advice' | 'unknown' | 'pass' | null {
    const own = checks.filter((check) => check.partId === partId);
    if (!own.length) return null;
    if (own.some(({ state, advisory }) => state === 'fail' && !advisory)) return 'fail';
    if (own.some(({ state }) => state === 'unknown')) return 'unknown';
    return own.some(({ state }) => state === 'fail') ? 'advice' : 'pass';
}

/**
 * The ONE path: the code levels a person drilled through, then the objects they went into. A crumb of either kind climbs to
 * itself; one of the code's own leaves every object first.
 */
export function joinScene(outer: SceneChrome | null, home: string, names: readonly string[], climbTo: (frames: number) => void): SceneChrome {
    const base: readonly WorldCrumb[] = outer?.crumbs.length ? outer.crumbs : [{ depth: 0, name: home }];
    const last = base.at(-1)!.depth;
    return {
        crumbs: [...base, ...names.map((name, index) => ({ depth: last + 1 + index, name }))],
        climb: (depth) => {
            climbTo(Math.max(0, depth - last));
            if (depth < last) outer?.climb(depth);
        },
        diagram: null,
        showDiagram: (id) => outer?.showDiagram(id) ?? false,
        code: outer?.code ?? false,
    };
}
