/**
 * Building an {@link AnatomyFlow} and turning it into the diagram the World draws.
 *
 * A hop's count comes from {@link measureOf} only: a number becomes `measured`, anything else becomes `not_measured`. No caller can
 * therefore default a missing count to zero.
 */
import { CREATION_CONNECTION_KINDS } from '../objectKinds.js';
import { countOf, message, nameOr, resolveAnatomyText, type AnatomyTranslate } from './text.js';
import type { AnatomyBoard, AnatomyFlow, AnatomyFlowEdge, AnatomyFlowNode, AnatomyObject, AnatomyText, FlowMeasure } from './types.js';

/** What the shared diagram accepts (`checkedDiagram` in packages/knowledge-graph-view). */
export const MAX_FLOW_NODES = 100;
export const MAX_FLOW_EDGES = 600;
const MAX_LABEL = 512;

export const NOT_MEASURED: FlowMeasure = { state: 'not_measured' };

/** A count that was read, or the fact that none was. */
export function measureOf(value: unknown): FlowMeasure {
  const count = countOf(value);
  return count === undefined ? NOT_MEASURED : { state: 'measured', count };
}

export const hop = (from: string, to: string, kind: string, measure: FlowMeasure = NOT_MEASURED, label?: AnatomyText): AnatomyFlowEdge =>
  ({ from, to, kind, measure, ...(label ? { label } : {}) });

/** Within the diagram's limits, and with no edge to a node that is not there. */
export function boundedFlow(nodes: readonly AnatomyFlowNode[], edges: readonly AnatomyFlowEdge[]): AnatomyFlow {
  const kept = nodes.slice(0, MAX_FLOW_NODES);
  const ids = new Set(kept.map((node) => node.id));
  return { nodes: kept, edges: edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)).slice(0, MAX_FLOW_EDGES) };
}

/** Each node passes to the next, and nobody counts it. */
export const chain = (ids: readonly string[], kind: string): AnatomyFlowEdge[] =>
  ids.slice(1).map((id, index) => hop(ids[index]!, id, kind));

export const objectName = (object: AnatomyObject): AnatomyText => nameOr(object.title, message('part.untitled'));

/** The objects directly connected to this one, with each connection, in the order they were drawn. */
export function neighboursOf(board: AnatomyBoard, objectId: string) {
  const byId = new Map(board.objects.map((object) => [object.id, object]));
  return board.connections.flatMap((connection) => {
    if (connection.fromId === connection.toId) return [];
    const incoming = connection.toId === objectId;
    if (!incoming && connection.fromId !== objectId) return [];
    const object = byId.get(incoming ? connection.fromId : connection.toId);
    return object ? [{ object, connection, incoming }] : [];
  });
}

const CONNECTION_KINDS: ReadonlySet<string> = new Set(CREATION_CONNECTION_KINDS);

export const connectionText = (kind: string): AnatomyText =>
  message(`connection.${CONNECTION_KINDS.has(kind) ? kind : 'reference'}`);

/** The default flow: what reaches this object on the board, and what it reaches. A drawn connection carries no count. */
export function connectionFlow(object: AnatomyObject, board: AnatomyBoard): AnatomyFlow {
  const neighbours = neighboursOf(board, object.id);
  const others = new Map(neighbours.map(({ object: other }) => [other.id, other]));
  return boundedFlow(
    [object, ...others.values()].map((entry) => ({ id: entry.id, label: objectName(entry), kind: 'participant', objectId: entry.id })),
    neighbours.map(({ connection }) => hop(connection.fromId, connection.toId, connection.kind, NOT_MEASURED,
      nameOr(connection.label, connectionText(connection.kind)))),
  );
}

/** The shared diagram's node and edge, plus what the World needs to open a step and to draw an unmeasured hop differently. */
export interface AnatomyDiagramNode { id: string; label: string; kind: string; partId?: string; objectId?: string }
export interface AnatomyDiagramEdge { from: string; to: string; kind: string; label: string; count?: number; measured: boolean }
export interface AnatomyDiagram { nodes: AnatomyDiagramNode[]; edges: AnatomyDiagramEdge[] }

function edgeText(edge: AnatomyFlowEdge): AnatomyText {
  const { measure, label } = edge;
  if (measure.state === 'not_measured') return label ? message('flow.labelNotMeasured', { label }) : message('flow.notMeasured');
  return label ? message('flow.labelCount', { label, count: measure.count }) : message('flow.count', { count: measure.count });
}

/**
 * The flow in the reader's language, as the one diagram renderer takes it. `count` is present only for a measured hop of one or
 * more, which is what the renderer accepts; a measured zero says so in its label, and an unmeasured hop says it is not measured.
 */
export function anatomyDiagram(flow: AnatomyFlow, translate: AnatomyTranslate, locale: string): AnatomyDiagram {
  const text = (value: AnatomyText) => resolveAnatomyText(value, translate, locale).slice(0, MAX_LABEL);
  return {
    nodes: flow.nodes.map(({ id, label, kind, partId, objectId }) =>
      ({ id, label: text(label), kind, ...(partId ? { partId } : {}), ...(objectId ? { objectId } : {}) })),
    edges: flow.edges.map((edge) => ({
      from: edge.from, to: edge.to, kind: edge.kind, label: text(edgeText(edge)), measured: edge.measure.state === 'measured',
      ...(edge.measure.state === 'measured' && edge.measure.count >= 1 ? { count: edge.measure.count } : {}),
    })),
  };
}
