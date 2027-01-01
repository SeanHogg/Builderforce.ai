/**
 * APPLY ONE CANVAS TOOL AS AN ASSIGNED AGENT — the access check, inside the write.
 *
 * It decides on what the call DOES, not on what it says: the contract's pure reducer runs the call on a copy of the board, and
 * every object the result added, changed, removed or re-wired is compared with the agent's saved access. So the rule holds for
 * every tool in the catalog, and for the next one, without a per-tool table that could miss a path to an object.
 *
 *   - Objects the agent may not read are taken out of the board before a read runs, and a call that names one is refused.
 *   - A change is applied only when EVERY object it touches allows an edit. Removing an object also removes its connections, so
 *     each connected object is touched too. Adding an object needs the default access to allow edits.
 *   - `ask` objects and `askFirst` tools are not applied: the answer lists what a person must approve. An approved call is
 *     decided again in full, and an `ask` object the person was not shown sends it back to them.
 *
 * Pure and synchronous, so `rewriteBoardGraph` runs it on the exact graph it then writes: nothing can change in between.
 */
import {
  applyCanvasBoardTool,
  type CanvasAgentToolKey,
  type CanvasBoardConnection,
  type CanvasBoardGraph,
  type CanvasBoardToolAuthor,
  type CanvasBoardToolOutcome,
} from '@builderforce/creation-canvas-contract';
import { accessLevelFor, type SessionAgentAccess } from './sessionAgentAccess';

/** What one call would touch: existing objects, and whether it adds one. */
export interface CanvasTouch {
  objectIds: string[];
  creates: boolean;
}

export interface AssignedAgentCall {
  tool: CanvasAgentToolKey;
  args: unknown;
  author: CanvasBoardToolAuthor;
  access: SessionAgentAccess;
  /** The agent's removals are marked for a person instead of applied. An approved call is already past that person. */
  removalWaits: boolean;
  /** What a person approved for THIS call; absent until one did. */
  approved?: CanvasTouch;
}

export type AssignedAgentOutcome =
  | { kind: 'applied'; graph: CanvasBoardGraph; result: Record<string, unknown>; changedIds: string[] }
  | { kind: 'unchanged'; result: Record<string, unknown> }
  | { kind: 'ask'; needs: CanvasTouch }
  | { kind: 'denied'; reason: string };

/** The board as this agent may see it: readable objects, and the connections between two of them. */
export function readableGraph(graph: CanvasBoardGraph, access: SessionAgentAccess): CanvasBoardGraph {
  const readable = new Set(graph.objects.filter((object) => accessLevelFor(access, object.id) !== 'none').map((object) => object.id));
  return {
    objects: graph.objects.filter((object) => readable.has(object.id)),
    connections: graph.connections.filter((edge) => readable.has(edge.sourceObjectId) && readable.has(edge.targetObjectId)),
  };
}

/** Every id a call names, whichever argument carries it. */
function namedIds(args: unknown): Set<string> {
  const values = args !== null && typeof args === 'object' ? Object.values(args as Record<string, unknown>).flat() : [];
  return new Set(values.filter((value): value is string => typeof value === 'string'));
}

/** Whether the call names an object, or a connection of an object, that the agent may not read. */
function namesHidden(graph: CanvasBoardGraph, visible: CanvasBoardGraph, args: unknown): boolean {
  if (visible.objects.length === graph.objects.length) return false;
  const named = namedIds(args);
  const seen = new Set([...visible.objects, ...visible.connections].map((row) => row.id));
  return [...graph.objects, ...graph.connections].some((row) => named.has(row.id) && !seen.has(row.id));
}

const endpoints = (edge: CanvasBoardConnection) => [edge.sourceObjectId, edge.targetObjectId];

/**
 * Every object that differs between two states of one board, by itself or by a connection it gained or lost. The reducer keeps an
 * untouched row's identity, so a row is compared by reference.
 */
export function changedIds(before: CanvasBoardGraph, after: CanvasBoardGraph): string[] {
  const touched = new Set<string>();
  const differing = <T extends { id: string }>(from: readonly T[], to: readonly T[]): T[] => {
    const a = new Set(from), b = new Set(to);
    return [...from.filter((row) => !b.has(row)), ...to.filter((row) => !a.has(row))];
  };
  for (const object of differing(before.objects, after.objects)) touched.add(object.id);
  for (const edge of differing(before.connections, after.connections)) for (const id of endpoints(edge)) touched.add(id);
  return [...touched];
}

/** What a change would touch on the board it starts from. */
export function touchedBy(before: CanvasBoardGraph, after: CanvasBoardGraph): CanvasTouch {
  const existing = new Set(before.objects.map((object) => object.id));
  const changed = changedIds(before, after);
  return { objectIds: changed.filter((id) => existing.has(id)), creates: changed.some((id) => !existing.has(id)) };
}

type Verdict = { kind: 'allowed' } | { kind: 'ask'; needs: CanvasTouch } | { kind: 'denied'; reason: string };

/** Whether `access` allows a change that touches `touch`, needs a person for it, or refuses it. */
export function decideTouch(access: SessionAgentAccess, tool: CanvasAgentToolKey, touch: CanvasTouch): Verdict {
  const refused = touch.objectIds.filter((id) => !['edit', 'ask'].includes(accessLevelFor(access, id)));
  if (refused.length > 0) {
    // Only objects the agent may read are named; the rest are counted.
    const named = refused.filter((id) => accessLevelFor(access, id) !== 'none').slice(0, 5);
    const others = refused.length - named.length;
    const which = named.length === 0
      ? `${others} ${others === 1 ? 'object' : 'objects'} this call would change`
      : `${refused.length === 1 ? 'object' : 'objects'} ${named.join(', ')}${others > 0 ? ` and ${others} more` : ''}`;
    return { kind: 'denied', reason: `This assignment does not allow you to edit ${which}. Nothing changed. Tell the person which change you would make.` };
  }
  if (touch.creates && access.default !== 'edit' && access.default !== 'ask') {
    return { kind: 'denied', reason: 'This assignment does not allow you to add objects to this session. Nothing changed. Tell the person what you would add.' };
  }
  const everything = access.askFirst.includes(tool);
  const objectIds = everything ? touch.objectIds : touch.objectIds.filter((id) => accessLevelFor(access, id) === 'ask');
  const creates = touch.creates && (everything || access.default === 'ask');
  return everything || objectIds.length > 0 || creates ? { kind: 'ask', needs: { objectIds, creates } } : { kind: 'allowed' };
}

const covers = (approved: CanvasTouch, needs: CanvasTouch): boolean =>
  (approved.creates || !needs.creates) && needs.objectIds.every((id) => approved.objectIds.includes(id));

const HIDDEN = 'This assignment does not allow you to read an object this call names. Nothing changed.';

/** Run the call on `graph` under the agent's access. Nothing is applied unless the answer is `applied`. */
export function applyAsAssignedAgent(graph: CanvasBoardGraph, call: AssignedAgentCall): AssignedAgentOutcome {
  const visible = readableGraph(graph, call.access);
  if (namesHidden(graph, visible, call.args)) return { kind: 'denied', reason: HIDDEN };

  const run = (on: CanvasBoardGraph, deleteNeedsApproval = false): CanvasBoardToolOutcome =>
    applyCanvasBoardTool(on, call.tool, call.args, call.author, { deleteNeedsApproval });

  // On the readable board first: a read ends here, and a refusal can describe only what the agent may see.
  const onVisible = run(visible);
  if ('unchanged' in onVisible) return { kind: 'unchanged', result: onVisible.result };

  const full = run(graph);
  if ('unchanged' in full) return { kind: 'denied', reason: HIDDEN };

  const verdict = decideTouch(call.access, call.tool, touchedBy(graph, full.graph));
  if (verdict.kind === 'denied') return verdict;
  if (verdict.kind === 'ask' && !(call.approved && covers(call.approved, verdict.needs))) return verdict;

  const marked = call.removalWaits && !call.approved ? run(graph, true) : full;
  return 'unchanged' in marked
    ? { kind: 'unchanged', result: marked.result }
    : { kind: 'applied', graph: marked.graph, result: marked.result, changedIds: changedIds(graph, marked.graph) };
}
