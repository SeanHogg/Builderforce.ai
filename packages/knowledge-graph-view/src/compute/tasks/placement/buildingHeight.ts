/**
 * What a building's height stands for on the Map / 3D level scene (the design's `HEIGHTS`): how many layers it has, its size in lines of code,
 * how many parts it holds (itself, every component / station / file below it, and the symbols in those files), or how
 * often it changed (the files' `churn` badge, summed). A child's value is scaled to the level's biggest sibling
 * (`scaledHeight`); a child with no reading (0 or no badge) stands at `HEIGHT_MIN`, the floor of the same scale (the complexity height, `heightOf`, applies only with no picker). Pure; worker-safe:
 * the placement computes it from the graph and the level it already holds, never on the main thread.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { worldPartitions } from '../../../surface/transit/worldFloor';

/** `layers` (the mockup's default, M:2801): a building stands as tall as the layers (storeys) it has, no other reading. */
export type BuildingHeight = 'layers' | 'loc' | 'parts' | 'changes';

/** The picker's choices, in the mockup's order (`HEIGHTS`: Layers, Lines, Parts, Changes). */
export const BUILDING_HEIGHTS: readonly BuildingHeight[] = ['layers', 'loc', 'parts', 'changes'];
/** The classic report view's height before the viewer chooses (no world shell). */
export const DEFAULT_BUILDING_HEIGHT: BuildingHeight = 'loc';
/** The Agent World's height before the viewer chooses: Layers, the mockup's current (`HEIGHTS`, M:2800-2801). */
export const WORLD_BUILDING_HEIGHT: BuildingHeight = 'layers';
/**
 * The readings that are a building's own storeys: the world draws its storeys at their natural height (no `heightScale`),
 * as the mockup's `heightK` returns 1 for them. The level scene still reads the count, scaled like any reading.
 */
export const NATURAL_HEIGHTS: ReadonlySet<BuildingHeight> = new Set(['layers']);

/** The design's scale: the shortest building is 0.4 units, the biggest sibling 3.5. */
export const HEIGHT_MIN = 0.4;
export const HEIGHT_SPAN = 3.1;

export const scaledHeight = (value: number, top: number): number => HEIGHT_MIN + (HEIGHT_SPAN * value) / top;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** The symbols each file holds: a symbol's ref is `<file ref>#<name>`. */
function symbolsByFile(g: KnowledgeGraph): Map<string, number> {
    const out = new Map<string, number>();
    for (const n of g.nodes) {
        if (n.kind !== 'symbol') continue;
        const at = (n.ref as string).indexOf('#');
        if (at > 0) { const file = (n.ref as string).slice(0, at); out.set(file, (out.get(file) ?? 0) + 1); }
    }
    return out;
}

/**
 * The reading of every child under `metric`, in `kids` order (0 = no reading). `lines` and `churn` are summed over the
 * files a child holds; `parts` is 1 + the parts of every child of it + (for a child with none) the symbols of its files.
 */
export function heightReadings<T extends { refs: readonly string[] }>(g: KnowledgeGraph, level: { below(child: T): readonly T[] }, kids: readonly T[], metric: BuildingHeight): number[] {
    const byRef = new Map(g.nodes.map((n) => [n.ref as string, n] as const));
    const sum = (refs: readonly string[], badge: string): number => refs.reduce((n, r) => n + num(byRef.get(r)?.badges?.[badge]), 0);
    if (metric === 'loc') return kids.map((c) => sum(c.refs, 'lines'));
    if (metric === 'changes') return kids.map((c) => sum(c.refs, 'churn'));
    if (metric === 'layers') {
        // The distinct architectural layers (the world's storeys: `worldPartitions`) its files are in.
        const layers = worldPartitions(g);
        return kids.map((c) => new Set(c.refs.flatMap((r) => (byRef.has(r) ? [layers.get(r) ?? 'other'] : []))).size);
    }
    const symbols = symbolsByFile(g);
    const parts = (c: T): number => {
        const inside = level.below(c);
        return 1 + (inside.length ? inside.reduce((n, k) => n + parts(k), 0) : c.refs.reduce((n, r) => n + (symbols.get(r) ?? 0), 0));
    };
    return kids.map(parts);
}
