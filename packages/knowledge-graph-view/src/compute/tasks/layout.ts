/** The 2D and 3D layouts as tasks. Both are the existing pure steppers; this only packs their answer for the wire. */

import type { KEdge, KNode } from '@seanhogg/builderforce-memory/knowledge';
import { layout2dTask } from '../../graph2d/layout2d';
import { layoutTask } from '../../scene/layout3d';
import type { IdleTask } from '../../useIdleSteps';
import { packPlaced } from '../placed';
import type { PlacedWire, Refs } from '../protocol';
import type { ComputeStore } from '../store';
import type { Handler } from './handler';

interface Placed { positions: ReadonlyMap<string, readonly number[]> }

/** A layout stepper over the request's subset, its positions packed to `dims` coordinates beside what `rest` keeps of its answer. */
const layoutHandler = <L extends Placed, R extends object>(
    start: (rootId: string, nodes: readonly KNode[], edges: readonly KEdge[]) => IdleTask<L>, dims: 2 | 3, rest: (layout: L) => R,
) => (store: ComputeStore, { refs, rootId }: { refs: Refs; rootId: string }): IdleTask<R & { placed: PlacedWire }> => {
    const { nodes, edges } = store.subset(refs);
    const task = start(rootId, nodes, edges);
    return {
        step: () => task.step(),
        result: () => { const l = task.result(); return { placed: packPlaced(nodes, l.positions, dims), ...rest(l) }; },
    };
};

export const layout2d: Handler<'layout2d'> = layoutHandler(layout2dTask, 2, ({ bands, bounds }) => ({ bands, bounds }));

export const layout3d: Handler<'layout3d'> = layoutHandler(layoutTask, 3, ({ planes }) => ({ planes }));
