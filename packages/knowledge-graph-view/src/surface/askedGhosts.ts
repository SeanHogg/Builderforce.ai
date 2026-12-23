/**
 * The named ghost buildings a question stands in the world (the mockup's `GHOSTS`, M:2054-2059, drawn at M:2482): while
 * a question whose row says `ghosts` is asked ("What am I missing?"), one dashed, translucent building per missing
 * fundamental (`capabilities`), standing on an empty lot with its name and an *Add?* button that asks an agent to add it
 * (the host's compose seam, as "Fix with agent" does). Each ghost targets the file it would go in when the reviewed graph
 * has one (the mockup's `GHOSTS[].file`): its lot stands in front of that file's building, and the ask names the file and
 * the line the mockup's run adds. A row's `zoomTo` is carried too, for the stage's rig (M:3222).
 *
 * The view provides them round the stage (`AskedGhostsContext`); the construction layer finds the lots
 * (`capabilityLots`) and draws them through the same `ghostBoxes` a scan's unread buildings use. Empty when the question
 * draws none.
 */

import { createContext, useMemo } from 'react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { pathOf } from '../graphModel';
import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { capabilityDef, capabilityTarget, missingCapabilities, type CapabilityId } from './capabilities';
import { questionDef, type QuestionId } from './questions';
import type { Station } from './stations';

type SceneKey = keyof KnowledgeGraphLabels['surface']['scene'];

/** Each fundamental's [caption, ask] words: the registry the ghosts read. */
const WORDS: Readonly<Record<CapabilityId, readonly [SceneKey, SceneKey]>> = {
    health: ['missingHealth', 'missingHealthAsk'],
    rate: ['missingRate', 'missingRateAsk'],
    error: ['missingError', 'missingErrorAsk'],
    backup: ['missingBackup', 'missingBackupAsk'],
};

export interface MissingGhost {
    id: CapabilityId;
    label: string;
    /** What the Add? button sends: the ask, with the file and the line when the graph has a file for it. */
    ask: string;
    /** The file ref it would go in, when the reviewed graph has one; its lot stands in front of that building. */
    target?: string;
    /** That file's path (the caption's tooltip). */
    file?: string;
}

export interface AskedGhosts {
    ghosts: readonly MissingGhost[];
    /** The Add? button's words. */
    addLabel: string;
    /** Its accessible name, `{label}: Add?` (the visible words after the ghost's name). */
    addAria: string;
    /** Sends a ghost's ask to an agent; absent ⇒ the ghost shows no button. */
    onAdd?: ((ask: string) => void) | undefined;
    /** The camera distance the asked question flies to (world units), absent ⇒ the rig stays. */
    zoomTo?: number;
}

export const NO_GHOSTS: AskedGhosts = { ghosts: [], addLabel: '', addAria: '' };

export const AskedGhostsContext = createContext<AskedGhosts>(NO_GHOSTS);

/**
 * What the checklist reads: every station's name and file refs, and every symbol ref (`<file>#name`) in the graph, so a
 * `healthCheck()` inside `routes.ts` counts as the app having a health check.
 */
export function capabilityNames(stations: readonly Station[], symbols: readonly string[] = []): string[] {
    return [...stations.flatMap((s) => [s.name, ...s.refs]), ...symbols];
}

/** The graph's symbol refs (`kind: 'symbol'`, `<file>#name`). */
export const symbolRefsOf = (graph: Pick<KnowledgeGraph, 'nodes'>): string[] => graph.nodes.filter((n) => n.kind === 'symbol').map((n) => n.ref);

/** The ghosts to stand: one per missing fundamental while a ghost-standing question is asked, in the checklist's order. */
export function askedGhosts(
    question: QuestionId, stations: readonly Station[], labels: KnowledgeGraphLabels, symbols: readonly string[] = [],
): readonly MissingGhost[] {
    if (!questionDef(question).ghosts || stations.length === 0) return [];
    const scene = labels.surface.scene;
    const files = new Map<string, string>();
    for (const s of stations) for (const ref of s.refs) { const path = pathOf(ref); if (path && !files.has(path)) files.set(path, ref); }
    const paths = [...files.keys()];
    return missingCapabilities(capabilityNames(stations, symbols)).map((id) => {
        const [label, ask] = WORDS[id];
        const file = capabilityTarget(id, paths);
        if (!file) return { id, label: scene[label], ask: scene[ask] };
        return { id, label: scene[label], ask: fillTemplate(scene.missingAskAt, { ask: scene[ask], file, line: capabilityDef(id).line }), target: files.get(file)!, file };
    });
}

/** {@link askedGhosts} over the surface, kept stable while its inputs are. */
export function useAskedGhosts(
    surface: { question: QuestionId; stations: { stations: readonly Station[] } },
    graph: Pick<KnowledgeGraph, 'nodes'>,
    labels: KnowledgeGraphLabels,
    onAdd: ((ask: string) => void) | undefined,
): AskedGhosts {
    const { question } = surface, stations = surface.stations.stations;
    const asks = !!questionDef(question).ghosts;
    // Only read the symbols while the question is asked; the list is stable while the graph is.
    const symbols = useMemo(() => (asks ? symbolRefsOf(graph) : NO_SYMBOLS), [asks, graph]);
    // The scan (the checklist over every name) depends only on what it reads…
    const scanned = useMemo(() => {
        const ghosts = askedGhosts(question, stations, labels, symbols);
        const zoomTo = questionDef(question).zoomTo;
        if (!ghosts.length) return zoomTo === undefined ? NO_GHOSTS : { ...NO_GHOSTS, zoomTo };
        return { ghosts, addLabel: labels.surface.scene.missingAdd, addAria: labels.surface.scene.missingAddAria, ...(zoomTo === undefined ? {} : { zoomTo }) };
    }, [question, stations, labels, symbols]);
    // …and the host's compose seam is attached in a cheap second step, so an unmemoised `onCompose` never rescans.
    return useMemo(() => (scanned.ghosts.length ? { ...scanned, onAdd } : scanned), [scanned, onAdd]);
}

const NO_SYMBOLS: readonly string[] = [];
