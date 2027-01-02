import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { CreationFlowNode } from '../CreationNode';
import { creationObjectName } from '../creationObjectRegistry';
import { stepOutletsOf } from './worldObjects';

/** The longest name a connection is stored with. */
export const STREET_NAME_MAX = 255;

/** A connection as the World's street between two objects: what its details show. */
export interface Street {
  id: string;
  from: string;
  to: string;
  name: string;
  /** Its name is the way out of a step that decides. A run follows it by that name, so it is not edited, and the street is not turned round. */
  wayOut: boolean;
  /** Whether it can go the other way: out of a step that decides only by one of that step's own ways out. */
  reversible: boolean;
}

/** The street between two objects, whichever way it goes; the last made where there are several. */
export function streetBetween(edges: readonly Edge[], one: string, other: string): Edge | undefined {
  return edges.findLast((edge) => (edge.source === one && edge.target === other) || (edge.source === other && edge.target === one));
}

export function streetOf(edge: Edge, nodes: readonly CreationFlowNode[]): Street {
  const source = nodes.find(({ id }) => id === edge.source), target = nodes.find(({ id }) => id === edge.target);
  const decides = (node: CreationFlowNode | undefined) => Boolean(node && stepOutletsOf(node));
  const wayOut = decides(source);
  return {
    id: edge.id,
    from: source ? creationObjectName(source.data) : edge.source,
    to: target ? creationObjectName(target.data) : edge.target,
    name: typeof edge.label === 'string' ? edge.label : '',
    wayOut,
    reversible: !wayOut && !decides(target),
  };
}
